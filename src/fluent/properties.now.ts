import { Property, Record } from '@servicenow/sdk/core'
import { adminRole, userRole } from './roles.now'

// Every setting installs once (#97): the install that first brings it in sets the value below, and later
// installs leave the admin's value alone (checked with developer-instance installs). Whether a member's
// upgrade does the same is still to be checked (tsanetgit/ServiceNow_app#97). A later change to a
// setting's description or choices doesn't reach instances that already have it.
// PROVISIONAL(tsanetgit/ServiceNow_app#97): install-once is checked only with developer-instance installs;
// a member's upgrade test decides whether it stays or changes.

const credentialAlias = Property({
    $id: Now.ID['prop_api_credential_alias'],
    $meta: { installMethod: 'once' },
    name: 'x_2256809_connect.api.credential_alias',
    type: 'string',
    // sys_id of the "TSANet Connect API" alias (key tsanet_api_alias in generated/keys.ts).
    value: '33bcb81f89e6424ab7b700383d41d033',
    description:
        'Connection alias sys_id. sys_id of the Connection & Credential alias that holds the TSANet API URL and OAuth client credentials',
    roles: { read: [userRole], write: [adminRole] },
})

const timeoutMs = Property({
    $id: Now.ID['prop_api_timeout_ms'],
    $meta: { installMethod: 'once' },
    name: 'x_2256809_connect.api.timeout_ms',
    type: 'integer',
    value: '60000',
    description: 'HTTP timeout (ms). Timeout for each TSANet API call',
    roles: { read: [userRole], write: [adminRole] },
})

const hostTable = Property({
    $id: Now.ID['prop_host_table'],
    $meta: { installMethod: 'once' },
    name: 'x_2256809_connect.host.table',
    type: 'string',
    value: 'sn_customerservice_case',
    description: 'Host tables. Comma-separated tables whose records link to a TSANet Case: sn_customerservice_case, incident, or both',
    roles: { read: [userRole], write: [adminRole] },
})

const inboundCreateHost = Property({
    $id: Now.ID['prop_inbound_create_host'],
    $meta: { installMethod: 'once' },
    name: 'x_2256809_connect.inbound.create_host',
    type: 'boolean',
    // Off by default: creating a case for an inbound request is each member's choice.
    value: 'false',
    description: 'Create host records for inbound requests. Create a record in the host table for an inbound request that matches none',
    roles: { read: [userRole], write: [adminRole] },
})

const autoAccept = Property({
    $id: Now.ID['prop_inbound_auto_accept'],
    $meta: { installMethod: 'once' },
    name: 'x_2256809_connect.inbound.auto_accept',
    type: 'boolean',
    // Off by default, and apart from inbound.create_host: accepting automatically is each member's choice.
    value: 'false',
    description:
        "Accept inbound requests automatically. Accept each new inbound request once it is linked to a case, naming the case's owner, else the default engineer",
    roles: { read: [userRole], write: [adminRole] },
})

const defaultEngineer = Property({
    $id: Now.ID['prop_inbound_default_engineer'],
    $meta: { installMethod: 'once' },
    name: 'x_2256809_connect.inbound.default_engineer',
    type: 'string',
    value: '',
    description:
        'Default engineer for automatic accept. User ID of the engineer TSANet gets when the linked case has no owner; their email must be in your company domain',
    roles: { read: [userRole], write: [adminRole] },
})

const nextSteps = Property({
    $id: Now.ID['prop_inbound_next_steps'],
    $meta: { installMethod: 'once' },
    name: 'x_2256809_connect.inbound.next_steps',
    type: 'string',
    value: 'Accepted automatically. The engineer named will contact you.',
    description: 'Next steps for automatic accept. The next steps the partner sees with an automatic accept',
    roles: { read: [userRole], write: [adminRole] },
})

const notesToWorkNotes = Property({
    $id: Now.ID['prop_notes_to_work_notes'],
    $meta: { installMethod: 'once' },
    name: 'x_2256809_connect.notes.to_work_notes',
    type: 'boolean',
    value: 'true',
    description:
        "Copy notes and responses to host work notes. Copy each new TSANet note and response to the linked host record's work notes once",
    roles: { read: [userRole], write: [adminRole] },
})

const notifyInboundGroup = Property({
    $id: Now.ID['prop_notify_inbound_group'],
    $meta: { installMethod: 'once' },
    name: 'x_2256809_connect.notify.inbound_group',
    type: 'string',
    value: '',
    description:
        'Group to notify about new inbound requests. Name of the group that gets an email and a bell message for each new request from a partner; empty notifies nobody',
    roles: { read: [userRole], write: [adminRole] },
})

const notifyOpenIn = Property({
    $id: Now.ID['prop_notify_open_in'],
    $meta: { installMethod: 'once' },
    name: 'x_2256809_connect.notify.open_in',
    type: 'choicelist',
    // The values are the workspace routes under /now/, as in tsanet-case-classic-pointer.now.ts.
    choices: ['CSM workspace=cwf/agent', 'Service Operations Workspace=sow', 'Classic form=classic'],
    value: 'cwf/agent',
    description: 'Open notifications in. Where the TSANet Case opens from a bell message or an email',
    roles: { read: [userRole], write: [adminRole] },
})

const lookbackDays = Property({
    $id: Now.ID['prop_sync_lookback_days'],
    $meta: { installMethod: 'once' },
    name: 'x_2256809_connect.sync.lookback_days',
    type: 'integer',
    value: '30',
    description: 'First sync lookback (days). How far back the first sync reads',
    roles: { read: [userRole], write: [adminRole] },
})

const overlapMinutes = Property({
    $id: Now.ID['prop_sync_overlap_minutes'],
    $meta: { installMethod: 'once' },
    name: 'x_2256809_connect.sync.overlap_minutes',
    type: 'integer',
    value: '10',
    description: 'Sync overlap (minutes). Each sync re-reads this many minutes before the last successful sync',
    roles: { read: [userRole], write: [adminRole] },
})

// Written by the sync after each run that stored every request; not on the Setup page.
// Clearing it makes the next run read back sync.lookback_days again.
Property({
    $id: Now.ID['prop_sync_last_success'],
    $meta: { installMethod: 'once' },
    name: 'x_2256809_connect.sync.last_success',
    type: 'string',
    value: '',
    description: 'Last successful sync (UTC). When the last sync that stored every request started',
    roles: { read: [adminRole], write: [adminRole] },
})

const debug = Property({
    $id: Now.ID['prop_debug'],
    $meta: { installMethod: 'once' },
    name: 'x_2256809_connect.debug',
    type: 'boolean',
    value: 'false',
    description: 'Debug logging. Log every TSANet API call to the system log',
    roles: { read: [userRole], write: [adminRole] },
})

// The Setup module opens system_properties_ui.do for this category by name.
export const setupCategory = Record({
    $id: Now.ID['setup_category'],
    table: 'sys_properties_category',
    data: {
        name: 'TSANet Connect',
        title: 'TSANet Connect setup',
    },
})

// Setup page entries, in the prototype's order.
Record({
    $id: Now.ID['setup_api_credential_alias'],
    table: 'sys_properties_category_m2m',
    data: { category: setupCategory, property: credentialAlias, order: 20 },
})
Record({
    $id: Now.ID['setup_api_timeout_ms'],
    table: 'sys_properties_category_m2m',
    data: { category: setupCategory, property: timeoutMs, order: 30 },
})
Record({
    $id: Now.ID['setup_host_table'],
    table: 'sys_properties_category_m2m',
    data: { category: setupCategory, property: hostTable, order: 40 },
})
Record({
    $id: Now.ID['setup_inbound_create_host'],
    table: 'sys_properties_category_m2m',
    data: { category: setupCategory, property: inboundCreateHost, order: 50 },
})
Record({
    $id: Now.ID['setup_inbound_auto_accept'],
    table: 'sys_properties_category_m2m',
    data: { category: setupCategory, property: autoAccept, order: 52 },
})
Record({
    $id: Now.ID['setup_inbound_default_engineer'],
    table: 'sys_properties_category_m2m',
    data: { category: setupCategory, property: defaultEngineer, order: 54 },
})
Record({
    $id: Now.ID['setup_inbound_next_steps'],
    table: 'sys_properties_category_m2m',
    data: { category: setupCategory, property: nextSteps, order: 56 },
})
Record({
    $id: Now.ID['setup_notes_to_work_notes'],
    table: 'sys_properties_category_m2m',
    data: { category: setupCategory, property: notesToWorkNotes, order: 60 },
})
Record({
    $id: Now.ID['setup_notify_inbound_group'],
    table: 'sys_properties_category_m2m',
    data: { category: setupCategory, property: notifyInboundGroup, order: 65 },
})
Record({
    $id: Now.ID['setup_notify_open_in'],
    table: 'sys_properties_category_m2m',
    data: { category: setupCategory, property: notifyOpenIn, order: 67 },
})
Record({
    $id: Now.ID['setup_sync_lookback_days'],
    table: 'sys_properties_category_m2m',
    data: { category: setupCategory, property: lookbackDays, order: 70 },
})
Record({
    $id: Now.ID['setup_sync_overlap_minutes'],
    table: 'sys_properties_category_m2m',
    data: { category: setupCategory, property: overlapMinutes, order: 80 },
})
Record({
    $id: Now.ID['setup_debug'],
    table: 'sys_properties_category_m2m',
    data: { category: setupCategory, property: debug, order: 90 },
})
