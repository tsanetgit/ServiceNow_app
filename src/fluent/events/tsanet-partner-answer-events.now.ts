import { Record } from '@servicenow/sdk/core'

// Queued by TSANetNotify for the partner's answers and closes. parm1 is the owner or the group (for the email),
// parm2 the users (for the bell message); the notifications in tsanet-answer-notifications.now.ts listen to them.
export const responseInboundEvent = Record({
    $id: Now.ID['event_response_inbound'],
    table: 'sysevent_register',
    data: {
        suffix: 'response.inbound',
        event_name: 'x_2256809_connect.response.inbound',
        table: 'x_2256809_connect_response',
        description: 'A TSANet partner answered a request',
        fired_by: 'TSANetNotify.partnerResponse',
    },
})

export const caseClosedEvent = Record({
    $id: Now.ID['event_case_closed'],
    table: 'sysevent_register',
    data: {
        suffix: 'case.closed',
        event_name: 'x_2256809_connect.case.closed',
        table: 'x_2256809_connect_case',
        description: 'A TSANet request the partner sent was closed',
        fired_by: 'TSANetNotify.partnerClosed',
    },
})
