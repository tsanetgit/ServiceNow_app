import { Record } from '@servicenow/sdk/core'

// Queued by TSANetSync for each new inbound request, when the admin chose a group to tell.
// parm1 is the group's sys_id (for the email), parm2 its members' sys_ids (for the bell message); the notifications in tsanet-inbound-notifications.now.ts listen to it.
export const inboundEvent = Record({
    $id: Now.ID['event_case_inbound'],
    table: 'sysevent_register',
    data: {
        suffix: 'case.inbound',
        event_name: 'x_2256809_connect.case.inbound',
        table: 'x_2256809_connect_case',
        description: 'A new inbound request arrived from a TSANet partner',
        fired_by: 'TSANetSync.storeOne',
    },
})
