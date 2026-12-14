/* REQUIREMENT ADR-028: Platform Contacts clients must derive the versioned APIS gateway URL `/v1/platform/contacts` and work with SDK API-key auth modules. */

import assert from 'node:assert/strict';
import test from 'node:test';
import { createApiKeyAuth } from '../auth/createApiKeyAuth.js';
import { diskd } from '../sdk/diskd.js';
import { withEnv, withFetchMock } from '../testing/fetchMock.js';

const wireContact = {
  id: 'contact-1',
  displayName: 'Alice Example',
  givenName: 'Alice',
  familyName: 'Example',
  title: null,
  tags: ['vip'],
  source: 'manual',
  isArchived: false,
  methods: [{ id: 'method-1', type: 'email', value: 'alice@example.com', isPrimary: true }],
  projectLinks: [{ projectId: 'proj-1', role: 'client' }],
  createdAt: '2026-04-08T10:00:00.000Z',
  updatedAt: '2026-04-08T10:00:00.000Z',
};

test('diskd.platform.contacts uses the versioned gateway path and forwards API-key workspace headers', async () => {
  await withEnv(
    {
      APIS_BASE_URL: 'https://apis.example',
      APIS_API_KEY: 'gateway-key',
    },
    async () => {
      await withFetchMock(
        () =>
          new Response(JSON.stringify([wireContact]), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          }),
        async (calls) => {
          const auth = createApiKeyAuth({ workspaceId: 'ws-1' });
          const client = diskd.platform.contacts({ auth });

          const result = await client.list({ source: 'manual', isArchived: false });

          assert.deepEqual(result, [wireContact]);
          assert.equal(
            calls[0]?.url,
            'https://apis.example/v1/platform/contacts/api/contacts?source=manual&isArchived=false'
          );
          assert.equal(calls[0]?.init?.method, 'GET');

          const headers = calls[0]?.init?.headers as Record<string, string> | undefined;
          assert.equal(headers?.['X-Api-Key'], 'gateway-key');
          assert.equal(headers?.['X-Workspace-Id'], 'ws-1');
        }
      );
    }
  );
});

test('contacts.create forwards initial contact methods in the request body', async () => {
  await withEnv(
    {
      APIS_BASE_URL: 'https://apis.example',
      APIS_API_KEY: 'gateway-key',
    },
    async () => {
      await withFetchMock(
        () =>
          new Response(JSON.stringify(wireContact), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          }),
        async (calls) => {
          const auth = createApiKeyAuth({ workspaceId: 'ws-1' });
          const client = diskd.platform.contacts({ auth, url: 'http://app-service:3000' });

          const result = await client.create({
            displayName: 'Alice Example',
            methods: [
              { type: 'email', value: 'alice@example.com', isPrimary: true },
              { type: 'phone', value: '+1 555 0100' },
            ],
          });

          assert.deepEqual(result, wireContact);
          assert.equal(calls[0]?.url, 'http://app-service:3000/api/contacts');
          assert.equal(calls[0]?.init?.method, 'POST');
          const body = JSON.parse(String(calls[0]?.init?.body)) as {
            readonly displayName: string;
            readonly methods: readonly {
              readonly type: string;
              readonly value: string;
              readonly isPrimary?: boolean;
            }[];
          };
          assert.deepEqual(body, {
            displayName: 'Alice Example',
            methods: [
              { type: 'email', value: 'alice@example.com', isPrimary: true },
              { type: 'phone', value: '+1 555 0100' },
            ],
          });
        }
      );
    }
  );
});

test('contacts.projectLinks.add posts to the nested REST route', async () => {
  await withEnv(
    {
      APIS_BASE_URL: 'https://apis.example',
      APIS_API_KEY: 'gateway-key',
    },
    async () => {
      await withFetchMock(
        () =>
          new Response(JSON.stringify(wireContact), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          }),
        async (calls) => {
          const auth = createApiKeyAuth({ workspaceId: 'ws-1' });
          const client = diskd.platform.contacts({ auth, url: 'http://app-service:3000' });

          const result = await client.projectLinks.add('contact-1', {
            projectId: 'proj-1',
            role: 'client',
          });

          assert.deepEqual(result, wireContact);
          assert.equal(
            calls[0]?.url,
            'http://app-service:3000/api/contacts/contact-1/project-links'
          );
          assert.equal(calls[0]?.init?.method, 'POST');
          const body = JSON.parse(String(calls[0]?.init?.body)) as {
            readonly projectId: string;
            readonly role: string;
          };
          assert.equal(body.projectId, 'proj-1');
          assert.equal(body.role, 'client');
        }
      );
    }
  );
});

test('contacts.companies, deals, timeline, settings, duplicates, and query call the /api/crm routes', async () => {
  await withEnv(
    {
      APIS_BASE_URL: 'https://apis.example',
      APIS_API_KEY: 'gateway-key',
    },
    async () => {
      await withFetchMock(
        () =>
          new Response(JSON.stringify({ items: [], total: 0, page: 1, pageSize: 25 }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          }),
        async (calls) => {
          const auth = createApiKeyAuth({ workspaceId: 'ws-1' });
          const client = diskd.platform.contacts({ auth });

          await client.query({ q: 'Alice', status: 'hot', tag: 'VIP', page: 2, pageSize: 50 });
          await client.companies.list({ q: 'Atelier', tag: 'Enterprise', page: 1, pageSize: 25 });
          await client.companies.create({ name: 'Atelier Lumiere', city: 'Paris', tags: ['VIP'] });
          await client.deals.list({ stageId: 'qualified', companyId: 'comp-1' });
          await client.deals.move('deal-1', { stageId: 'won', orderIndex: 0, expectedVersion: 2 });
          await client.timeline.create({
            kind: 'task',
            contactId: 'contact-1',
            title: 'Send proposal',
            body: 'Follow up with CFO',
          });
          await client.timeline.postpone('item-1', 'tomorrow');
          await client.settings.get();
          await client.duplicates.list();

          assert.equal(
            calls[0]?.url,
            'https://apis.example/v1/platform/contacts/api/contacts/query?q=Alice&status=hot&tag=VIP&page=2&pageSize=50'
          );
          assert.equal(
            calls[1]?.url,
            'https://apis.example/v1/platform/contacts/api/crm/companies?q=Atelier&tag=Enterprise&page=1&pageSize=25'
          );
          assert.equal(
            calls[2]?.url,
            'https://apis.example/v1/platform/contacts/api/crm/companies'
          );
          assert.equal(calls[2]?.init?.method, 'POST');
          assert.equal(
            calls[3]?.url,
            'https://apis.example/v1/platform/contacts/api/crm/deals?stageId=qualified&companyId=comp-1'
          );
          assert.equal(
            calls[4]?.url,
            'https://apis.example/v1/platform/contacts/api/crm/deals/deal-1/move'
          );
          assert.equal(calls[4]?.init?.method, 'POST');
          assert.equal(calls[5]?.url, 'https://apis.example/v1/platform/contacts/api/crm/timeline');
          assert.equal(
            calls[6]?.url,
            'https://apis.example/v1/platform/contacts/api/crm/timeline/item-1/postpone'
          );
          assert.equal(calls[7]?.url, 'https://apis.example/v1/platform/contacts/api/crm/settings');
          assert.equal(
            calls[8]?.url,
            'https://apis.example/v1/platform/contacts/api/crm/duplicates'
          );
        }
      );
    }
  );
});
