import { BusinessRule } from '@servicenow/sdk/core'

// The partner's answers and closes (#81): tell the owner of the linked case or incident. Each only queues an
// event, so storing the answer or the request never waits on the notification.

// Each answer is stored once, by its TSANet response id, so storing it again or a second webhook delivery
// can't fire it twice. TSANetNotify.partnerResponse tells the partner's answers apart from ours.
BusinessRule({
    $id: Now.ID['br_response_partner_notify'],
    name: 'TSANet - partner answer notification',
    table: 'x_2256809_connect_response',
    when: 'after',
    action: ['insert'],
    order: 200,
    active: true,
    description: 'Queues the partner-answer notification for a new answer from the partner (TSANetNotify.partnerResponse).',
    script: `(function executeRule(current, previous) {
    new TSANetNotify().partnerResponse(current);
})(current, previous);`,
})

// Only the submitting side can close, so a request the partner sent was closed by the partner (or by TSANet,
// after 30 days without activity). A request first stored already closed is an insert, so it doesn't fire.
BusinessRule({
    $id: Now.ID['br_case_partner_closed_notify'],
    name: 'TSANet - partner closed notification',
    table: 'x_2256809_connect_case',
    when: 'after',
    action: ['update'],
    order: 200,
    active: true,
    condition: "current.status.changesTo('CLOSED') && current.direction == 'INBOUND'",
    description: 'Queues the closed-request notification when a request the partner sent is closed (TSANetNotify.partnerClosed).',
    script: `(function executeRule(current, previous) {
    new TSANetNotify().partnerClosed(current);
})(current, previous);`,
})
