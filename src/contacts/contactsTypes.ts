// Contacts & CRM domain types.
// Wire format is camelCase (same as app-service backend DTOs).

export type ContactSource = 'manual' | 'google' | 'import';

export type ContactStatus = 'cold' | 'warm' | 'hot' | 'in_contract';

export type CrmCustomFieldValue = string | number | boolean | null;
export type CrmCustomFieldsMap = Readonly<Record<string, CrmCustomFieldValue>>;

export type CrmLastSeenBucket = 'today' | 'this_week' | 'this_month' | 'older' | 'never';

export type CrmSortDirection = 'asc' | 'desc';

export type ContactMethod = {
  readonly id: string;
  readonly type: 'email' | 'phone';
  readonly value: string;
  readonly isPrimary: boolean;
};

export type ContactProjectLink = {
  readonly projectId: string;
  readonly role: 'stakeholder' | 'client' | 'vendor' | 'teammate' | 'other';
};

export type Contact = {
  readonly id: string;
  readonly displayName: string;
  readonly givenName: string | null;
  readonly familyName: string | null;
  readonly title: string | null;
  readonly status?: ContactStatus | null;
  readonly companyId?: string | null;
  readonly companyName?: string | null;
  readonly background?: string | null;
  readonly lastActivityAt?: string | null;
  readonly customFields?: CrmCustomFieldsMap;
  readonly version?: number;
  readonly pendingTasksCount?: number;
  readonly tags: readonly string[];
  readonly source: ContactSource;
  readonly isArchived: boolean;
  readonly methods: readonly ContactMethod[];
  readonly projectLinks: readonly ContactProjectLink[];
  readonly createdAt: string;
  readonly updatedAt: string;
};

export type CrmPaginatedResponse<T> = {
  readonly items: readonly T[];
  readonly total: number;
  readonly page: number;
  readonly pageSize: number;
};

export type ListContactsParams = {
  readonly source?: ContactSource;
  readonly isArchived?: boolean;
  readonly projectId?: string;
};

export type QueryContactsParams = {
  readonly q?: string;
  readonly status?: ContactStatus;
  readonly tag?: string;
  readonly lastSeen?: CrmLastSeenBucket;
  readonly hasPendingTasks?: boolean;
  readonly companyId?: string;
  readonly projectId?: string;
  readonly isArchived?: boolean;
  readonly sortBy?: 'displayName' | 'lastActivityAt' | 'createdAt' | 'updatedAt' | 'status';
  readonly sortDir?: CrmSortDirection;
  readonly page?: number;
  readonly pageSize?: number;
};

export type SearchContactsParams = {
  readonly query: string;
};

export type CreateContactParams = {
  readonly displayName: string;
  readonly givenName?: string | null;
  readonly familyName?: string | null;
  readonly title?: string | null;
  readonly status?: ContactStatus | null;
  readonly companyId?: string | null;
  readonly companyName?: string | null;
  readonly background?: string | null;
  readonly customFields?: CrmCustomFieldsMap;
  readonly tags?: readonly string[];
  readonly source?: ContactSource;
  readonly methods?: readonly AddContactMethodParams[];
};

export type UpdateContactParams = {
  readonly displayName?: string;
  readonly givenName?: string | null;
  readonly familyName?: string | null;
  readonly title?: string | null;
  readonly status?: ContactStatus | null;
  readonly companyId?: string | null;
  readonly companyName?: string | null;
  readonly background?: string | null;
  readonly customFields?: CrmCustomFieldsMap;
  readonly expectedVersion?: number;
  readonly tags?: readonly string[];
};

export type AddContactMethodParams = {
  readonly type: 'email' | 'phone';
  readonly value: string;
  readonly isPrimary?: boolean;
};

export type LinkContactToProjectParams = {
  readonly projectId: string;
  readonly role?: 'stakeholder' | 'client' | 'vendor' | 'teammate' | 'other';
};

// -- CRM Companies --

export type CrmCompany = {
  readonly id: string;
  readonly name: string;
  readonly sector: string | null;
  readonly city: string | null;
  readonly website: string | null;
  readonly description: string | null;
  readonly tags: readonly string[];
  readonly customFields: CrmCustomFieldsMap;
  readonly version: number;
  readonly isArchived: boolean;
  readonly lastActivityAt: string | null;
  readonly contactsCount: number;
  readonly dealsCount: number;
  readonly totalDealsAmount: number;
  readonly createdAt: string;
  readonly updatedAt: string;
};

export type CrmCompanyDetail = CrmCompany & {
  readonly contacts: readonly Contact[];
  readonly deals: readonly CrmDeal[];
  readonly timeline: readonly CrmTimelineItem[];
};

export type ListCrmCompaniesParams = {
  readonly q?: string;
  readonly tag?: string;
  readonly sector?: string;
  readonly isArchived?: boolean;
  readonly sortBy?: 'name' | 'createdAt' | 'lastActivityAt' | 'contactsCount';
  readonly sortDir?: CrmSortDirection;
  readonly page?: number;
  readonly pageSize?: number;
};

export type CreateCrmCompanyParams = {
  readonly name: string;
  readonly sector?: string | null;
  readonly city?: string | null;
  readonly website?: string | null;
  readonly description?: string | null;
  readonly tags?: readonly string[];
  readonly customFields?: CrmCustomFieldsMap;
};

export type UpdateCrmCompanyParams = {
  readonly name?: string;
  readonly sector?: string | null;
  readonly city?: string | null;
  readonly website?: string | null;
  readonly description?: string | null;
  readonly tags?: readonly string[];
  readonly customFields?: CrmCustomFieldsMap;
  readonly isArchived?: boolean;
  readonly expectedVersion?: number;
};

// -- CRM Deals --

export type CrmDealStage = {
  readonly id: string;
  readonly name: string;
  readonly color: string;
  readonly orderIndex: number;
  readonly isWon: boolean;
  readonly isLost: boolean;
};

export type CrmDeal = {
  readonly id: string;
  readonly title: string;
  readonly companyId: string | null;
  readonly companyName: string | null;
  readonly contactId: string | null;
  readonly contactName: string | null;
  readonly stageId: string;
  readonly amount: number;
  readonly currency: string;
  readonly expectedCloseDate: string | null;
  readonly description: string | null;
  readonly orderIndex: number;
  readonly customFields: CrmCustomFieldsMap;
  readonly version: number;
  readonly isArchived: boolean;
  readonly createdAt: string;
  readonly updatedAt: string;
};

export type ListCrmDealsParams = {
  readonly q?: string;
  readonly stageId?: string;
  readonly companyId?: string;
  readonly contactId?: string;
  readonly isArchived?: boolean;
};

export type ListCrmDealsResponse = {
  readonly items: readonly CrmDeal[];
  readonly stages: readonly CrmDealStage[];
};

export type CreateCrmDealParams = {
  readonly title: string;
  readonly companyId?: string | null;
  readonly contactId?: string | null;
  readonly stageId?: string;
  readonly amount?: number;
  readonly currency?: string;
  readonly expectedCloseDate?: string | null;
  readonly description?: string | null;
  readonly customFields?: CrmCustomFieldsMap;
};

export type UpdateCrmDealParams = {
  readonly title?: string;
  readonly companyId?: string | null;
  readonly contactId?: string | null;
  readonly stageId?: string;
  readonly amount?: number;
  readonly currency?: string;
  readonly expectedCloseDate?: string | null;
  readonly description?: string | null;
  readonly customFields?: CrmCustomFieldsMap;
  readonly isArchived?: boolean;
  readonly expectedVersion?: number;
};

export type MoveCrmDealParams = {
  readonly stageId: string;
  readonly orderIndex: number;
  readonly expectedVersion?: number;
};

// -- CRM Timeline (Notes, Activities, Tasks) --

export type CrmTimelineKind = 'note' | 'activity' | 'task';
export type CrmActivityType = 'call' | 'meeting' | 'email';
export type CrmPostponePreset = 'tomorrow' | 'next_week';

export type CrmTimelineItem = {
  readonly id: string;
  readonly kind: CrmTimelineKind;
  readonly activityType: CrmActivityType | null;
  readonly contactId: string | null;
  readonly companyId: string | null;
  readonly dealId: string | null;
  readonly title: string | null;
  readonly body: string;
  readonly dueAt: string | null;
  readonly completedAt: string | null;
  readonly occurredAt: string;
  readonly createdAt: string;
  readonly updatedAt: string;
};

export type ListCrmTimelineParams = {
  readonly contactId?: string;
  readonly companyId?: string;
  readonly dealId?: string;
  readonly kind?: CrmTimelineKind;
  readonly pendingOnly?: boolean;
};

export type CreateCrmTimelineItemParams = {
  readonly kind: CrmTimelineKind;
  readonly activityType?: CrmActivityType | null;
  readonly contactId?: string | null;
  readonly companyId?: string | null;
  readonly dealId?: string | null;
  readonly title?: string | null;
  readonly body: string;
  readonly dueAt?: string | null;
  readonly occurredAt?: string | null;
};

export type UpdateCrmTimelineItemParams = {
  readonly title?: string | null;
  readonly body?: string;
  readonly dueAt?: string | null;
  readonly completed?: boolean;
  readonly activityType?: CrmActivityType | null;
};

// -- CRM Settings & Duplicates --

export type CrmTagDefinition = {
  readonly id: string;
  readonly name: string;
  readonly color: string;
};

export type CrmCustomFieldDef = {
  readonly id: string;
  readonly entityType: 'contact' | 'company' | 'deal';
  readonly key: string;
  readonly label: string;
  readonly fieldType: 'text' | 'number' | 'date' | 'select' | 'boolean';
  readonly options?: readonly string[];
};

export type CrmSettings = {
  readonly tags: readonly CrmTagDefinition[];
  readonly dealStages: readonly CrmDealStage[];
  readonly customFields: readonly CrmCustomFieldDef[];
  readonly updatedAt: string;
};

export type UpdateCrmSettingsParams = {
  readonly tags?: readonly CrmTagDefinition[];
  readonly dealStages?: readonly CrmDealStage[];
  readonly customFields?: readonly CrmCustomFieldDef[];
};

export type CrmDuplicateCandidate = {
  readonly id: string;
  readonly contactAId: string;
  readonly contactBId: string;
  readonly reason: 'sameEmail' | 'sameName';
  readonly matchedValue: string;
  readonly contactA: {
    readonly id: string;
    readonly displayName: string;
    readonly companyName: string | null;
    readonly createdAt: string;
  };
  readonly contactB: {
    readonly id: string;
    readonly displayName: string;
    readonly companyName: string | null;
    readonly createdAt: string;
  };
};

/**
 * Contacts & CRM REST client.
 *
 * Obtain via `diskd.platform.contacts({ auth })`.
 * Maps to app-service `/api/contacts` and `/api/crm/*` endpoints.
 */
export type ContactsClient = {
  readonly list: (params?: ListContactsParams) => Promise<readonly Contact[]>;
  readonly query: (params?: QueryContactsParams) => Promise<CrmPaginatedResponse<Contact>>;
  readonly search: (params: SearchContactsParams) => Promise<readonly Contact[]>;
  readonly get: (contactId: string) => Promise<Contact>;
  readonly create: (params: CreateContactParams) => Promise<Contact>;
  readonly update: (contactId: string, params: UpdateContactParams) => Promise<Contact>;
  readonly archive: (contactId: string) => Promise<Contact>;
  readonly delete: (contactId: string) => Promise<void>;
  readonly methods: {
    readonly add: (contactId: string, params: AddContactMethodParams) => Promise<Contact>;
    readonly remove: (contactId: string, methodId: string) => Promise<void>;
  };
  readonly projectLinks: {
    readonly add: (contactId: string, params: LinkContactToProjectParams) => Promise<Contact>;
    readonly remove: (contactId: string, projectId: string) => Promise<void>;
  };
  readonly companies: {
    readonly list: (params?: ListCrmCompaniesParams) => Promise<CrmPaginatedResponse<CrmCompany>>;
    readonly get: (companyId: string) => Promise<CrmCompanyDetail>;
    readonly create: (params: CreateCrmCompanyParams) => Promise<CrmCompany>;
    readonly update: (companyId: string, params: UpdateCrmCompanyParams) => Promise<CrmCompany>;
    readonly delete: (companyId: string) => Promise<void>;
  };
  readonly deals: {
    readonly list: (params?: ListCrmDealsParams) => Promise<ListCrmDealsResponse>;
    readonly get: (dealId: string) => Promise<CrmDeal>;
    readonly create: (params: CreateCrmDealParams) => Promise<CrmDeal>;
    readonly update: (dealId: string, params: UpdateCrmDealParams) => Promise<CrmDeal>;
    readonly move: (dealId: string, params: MoveCrmDealParams) => Promise<CrmDeal>;
    readonly delete: (dealId: string) => Promise<void>;
  };
  readonly timeline: {
    readonly list: (params?: ListCrmTimelineParams) => Promise<readonly CrmTimelineItem[]>;
    readonly create: (params: CreateCrmTimelineItemParams) => Promise<CrmTimelineItem>;
    readonly update: (
      itemId: string,
      params: UpdateCrmTimelineItemParams
    ) => Promise<CrmTimelineItem>;
    readonly postpone: (itemId: string, preset: CrmPostponePreset) => Promise<CrmTimelineItem>;
    readonly delete: (itemId: string) => Promise<void>;
  };
  readonly settings: {
    readonly get: () => Promise<CrmSettings>;
    readonly update: (params: UpdateCrmSettingsParams) => Promise<CrmSettings>;
  };
  readonly duplicates: {
    readonly list: () => Promise<readonly CrmDuplicateCandidate[]>;
    readonly dismiss: (contactAId: string, contactBId: string) => Promise<void>;
    readonly undismiss: (contactAId: string, contactBId: string) => Promise<void>;
  };
};
