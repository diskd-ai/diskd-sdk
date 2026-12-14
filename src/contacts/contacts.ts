import type { AuthModule } from '../auth/types.js';
import { resolveDiskdGatewayUrl } from '../env/baseUrl.js';
import { type HttpMethod, httpRequest, resolveAuthHeaders } from '../sdk/http.js';
import type {
  AddContactMethodParams,
  Contact,
  ContactsClient,
  CreateContactParams,
  CreateCrmCompanyParams,
  CreateCrmDealParams,
  CreateCrmTimelineItemParams,
  CrmCompany,
  CrmCompanyDetail,
  CrmDeal,
  CrmDuplicateCandidate,
  CrmPaginatedResponse,
  CrmPostponePreset,
  CrmSettings,
  CrmTimelineItem,
  LinkContactToProjectParams,
  ListContactsParams,
  ListCrmCompaniesParams,
  ListCrmDealsParams,
  ListCrmDealsResponse,
  ListCrmTimelineParams,
  MoveCrmDealParams,
  QueryContactsParams,
  SearchContactsParams,
  UpdateContactParams,
  UpdateCrmCompanyParams,
  UpdateCrmDealParams,
  UpdateCrmSettingsParams,
  UpdateCrmTimelineItemParams,
} from './contactsTypes.js';

/**
 * buildQuery renders optional Contacts & CRM query params using the standard platform client pattern.
 */
const buildQuery = (entries: readonly (readonly [string, string | undefined])[]): string => {
  const parts: string[] = [];
  for (const [key, value] of entries) {
    if (value !== undefined) {
      parts.push(`${key}=${encodeURIComponent(value)}`);
    }
  }
  return parts.length > 0 ? `?${parts.join('&')}` : '';
};

const optBool = (value: boolean | undefined): string | undefined =>
  value !== undefined ? String(value) : undefined;

const optNum = (value: number | undefined): string | undefined =>
  value !== undefined ? String(value) : undefined;

/**
 * createContactsClient builds the Contacts & CRM REST client bound to an auth module.
 */
export const createContactsClient = (params: {
  readonly auth: AuthModule;
  readonly url?: string;
}): ContactsClient => {
  const baseUrl = (params.url ?? resolveDiskdGatewayUrl('platform/contacts')).replace(/\/+$/, '');

  /**
   * request centralizes auth headers and HTTP invocation for the Contacts & CRM client.
   */
  const request = async <T>(
    method: HttpMethod,
    path: string,
    opts: { readonly body?: unknown } = {}
  ): Promise<T> => {
    const authHeaders = await resolveAuthHeaders(params.auth);
    return httpRequest<T>(
      {
        method,
        url: `${baseUrl}${path}`,
        authHeaders,
        body: opts.body,
      },
      'Contacts'
    );
  };

  /**
   * encId safely escapes a path identifier used in REST routes.
   */
  const encId = (id: string): string => encodeURIComponent(id);

  return {
    list: async (listParams?: ListContactsParams): Promise<readonly Contact[]> => {
      const query = buildQuery([
        ['source', listParams?.source],
        ['isArchived', optBool(listParams?.isArchived)],
        ['projectId', listParams?.projectId],
      ]);
      return request<readonly Contact[]>('GET', `/api/contacts${query}`);
    },

    query: async (queryParams?: QueryContactsParams): Promise<CrmPaginatedResponse<Contact>> => {
      const query = buildQuery([
        ['q', queryParams?.q],
        ['status', queryParams?.status],
        ['tag', queryParams?.tag],
        ['lastSeen', queryParams?.lastSeen],
        ['hasPendingTasks', optBool(queryParams?.hasPendingTasks)],
        ['companyId', queryParams?.companyId],
        ['projectId', queryParams?.projectId],
        ['isArchived', optBool(queryParams?.isArchived)],
        ['sortBy', queryParams?.sortBy],
        ['sortDir', queryParams?.sortDir],
        ['page', optNum(queryParams?.page)],
        ['pageSize', optNum(queryParams?.pageSize)],
      ]);
      return request<CrmPaginatedResponse<Contact>>('GET', `/api/contacts/query${query}`);
    },

    search: async (searchParams: SearchContactsParams): Promise<readonly Contact[]> => {
      const query = buildQuery([['query', searchParams.query]]);
      return request<readonly Contact[]>('GET', `/api/contacts/search${query}`);
    },

    get: async (contactId: string): Promise<Contact> => {
      return request<Contact>('GET', `/api/contacts/${encId(contactId)}`);
    },

    create: async (createParams: CreateContactParams): Promise<Contact> => {
      return request<Contact>('POST', '/api/contacts', {
        body: createParams,
      });
    },

    update: async (contactId: string, updateParams: UpdateContactParams): Promise<Contact> => {
      return request<Contact>('PATCH', `/api/contacts/${encId(contactId)}`, {
        body: updateParams,
      });
    },

    archive: async (contactId: string): Promise<Contact> => {
      return request<Contact>('POST', `/api/contacts/${encId(contactId)}/archive`);
    },

    delete: async (contactId: string): Promise<void> => {
      await request<unknown>('DELETE', `/api/contacts/${encId(contactId)}`);
    },

    methods: {
      add: async (contactId: string, methodParams: AddContactMethodParams): Promise<Contact> => {
        return request<Contact>('POST', `/api/contacts/${encId(contactId)}/methods`, {
          body: methodParams,
        });
      },

      remove: async (contactId: string, methodId: string): Promise<void> => {
        await request<unknown>(
          'DELETE',
          `/api/contacts/${encId(contactId)}/methods/${encId(methodId)}`
        );
      },
    },

    projectLinks: {
      add: async (contactId: string, linkParams: LinkContactToProjectParams): Promise<Contact> => {
        return request<Contact>('POST', `/api/contacts/${encId(contactId)}/project-links`, {
          body: linkParams,
        });
      },

      remove: async (contactId: string, projectId: string): Promise<void> => {
        await request<unknown>(
          'DELETE',
          `/api/contacts/${encId(contactId)}/project-links/${encId(projectId)}`
        );
      },
    },

    companies: {
      list: async (
        listParams?: ListCrmCompaniesParams
      ): Promise<CrmPaginatedResponse<CrmCompany>> => {
        const query = buildQuery([
          ['q', listParams?.q],
          ['tag', listParams?.tag],
          ['sector', listParams?.sector],
          ['isArchived', optBool(listParams?.isArchived)],
          ['sortBy', listParams?.sortBy],
          ['sortDir', listParams?.sortDir],
          ['page', optNum(listParams?.page)],
          ['pageSize', optNum(listParams?.pageSize)],
        ]);
        return request<CrmPaginatedResponse<CrmCompany>>('GET', `/api/crm/companies${query}`);
      },

      get: async (companyId: string): Promise<CrmCompanyDetail> => {
        return request<CrmCompanyDetail>('GET', `/api/crm/companies/${encId(companyId)}`);
      },

      create: async (createParams: CreateCrmCompanyParams): Promise<CrmCompany> => {
        return request<CrmCompany>('POST', '/api/crm/companies', {
          body: createParams,
        });
      },

      update: async (
        companyId: string,
        updateParams: UpdateCrmCompanyParams
      ): Promise<CrmCompany> => {
        return request<CrmCompany>('PATCH', `/api/crm/companies/${encId(companyId)}`, {
          body: updateParams,
        });
      },

      delete: async (companyId: string): Promise<void> => {
        await request<unknown>('DELETE', `/api/crm/companies/${encId(companyId)}`);
      },
    },

    deals: {
      list: async (listParams?: ListCrmDealsParams): Promise<ListCrmDealsResponse> => {
        const query = buildQuery([
          ['q', listParams?.q],
          ['stageId', listParams?.stageId],
          ['companyId', listParams?.companyId],
          ['contactId', listParams?.contactId],
          ['isArchived', optBool(listParams?.isArchived)],
        ]);
        return request<ListCrmDealsResponse>('GET', `/api/crm/deals${query}`);
      },

      get: async (dealId: string): Promise<CrmDeal> => {
        return request<CrmDeal>('GET', `/api/crm/deals/${encId(dealId)}`);
      },

      create: async (createParams: CreateCrmDealParams): Promise<CrmDeal> => {
        return request<CrmDeal>('POST', '/api/crm/deals', {
          body: createParams,
        });
      },

      update: async (dealId: string, updateParams: UpdateCrmDealParams): Promise<CrmDeal> => {
        return request<CrmDeal>('PATCH', `/api/crm/deals/${encId(dealId)}`, {
          body: updateParams,
        });
      },

      move: async (dealId: string, moveParams: MoveCrmDealParams): Promise<CrmDeal> => {
        return request<CrmDeal>('POST', `/api/crm/deals/${encId(dealId)}/move`, {
          body: moveParams,
        });
      },

      delete: async (dealId: string): Promise<void> => {
        await request<unknown>('DELETE', `/api/crm/deals/${encId(dealId)}`);
      },
    },

    timeline: {
      list: async (listParams?: ListCrmTimelineParams): Promise<readonly CrmTimelineItem[]> => {
        const query = buildQuery([
          ['contactId', listParams?.contactId],
          ['companyId', listParams?.companyId],
          ['dealId', listParams?.dealId],
          ['kind', listParams?.kind],
          ['pendingOnly', optBool(listParams?.pendingOnly)],
        ]);
        return request<readonly CrmTimelineItem[]>('GET', `/api/crm/timeline${query}`);
      },

      create: async (createParams: CreateCrmTimelineItemParams): Promise<CrmTimelineItem> => {
        return request<CrmTimelineItem>('POST', '/api/crm/timeline', {
          body: createParams,
        });
      },

      update: async (
        itemId: string,
        updateParams: UpdateCrmTimelineItemParams
      ): Promise<CrmTimelineItem> => {
        return request<CrmTimelineItem>('PATCH', `/api/crm/timeline/${encId(itemId)}`, {
          body: updateParams,
        });
      },

      postpone: async (itemId: string, preset: CrmPostponePreset): Promise<CrmTimelineItem> => {
        return request<CrmTimelineItem>('POST', `/api/crm/timeline/${encId(itemId)}/postpone`, {
          body: { preset },
        });
      },

      delete: async (itemId: string): Promise<void> => {
        await request<unknown>('DELETE', `/api/crm/timeline/${encId(itemId)}`);
      },
    },

    settings: {
      get: async (): Promise<CrmSettings> => {
        return request<CrmSettings>('GET', '/api/crm/settings');
      },

      update: async (updateParams: UpdateCrmSettingsParams): Promise<CrmSettings> => {
        return request<CrmSettings>('PUT', '/api/crm/settings', {
          body: updateParams,
        });
      },
    },

    duplicates: {
      list: async (): Promise<readonly CrmDuplicateCandidate[]> => {
        return request<readonly CrmDuplicateCandidate[]>('GET', '/api/crm/duplicates');
      },

      dismiss: async (contactAId: string, contactBId: string): Promise<void> => {
        await request<unknown>('POST', '/api/crm/duplicates/dismiss', {
          body: { contactAId, contactBId },
        });
      },

      undismiss: async (contactAId: string, contactBId: string): Promise<void> => {
        const query = buildQuery([
          ['contactAId', contactAId],
          ['contactBId', contactBId],
        ]);
        await request<unknown>('DELETE', `/api/crm/duplicates/dismiss${query}`);
      },
    },
  };
};
