import { BusinessRule } from '@servicenow/sdk/core'

// A note the partner added (#81): tells the owner of the linked case or incident. Each note is stored once,
// by its TSANet token, so storing the same note again or a second webhook delivery can't fire it twice.
// Only queues an event, so storing the note never waits on the notification.
BusinessRule({
    $id: Now.ID['br_note_partner_notify'],
    name: 'TSANet - partner note notification',
    table: 'x_2256809_connect_note',
    when: 'after',
    action: ['insert'],
    order: 200,
    active: true,
    condition: "current.direction == 'INBOUND'",
    description: 'Queues the partner-note notification for a new note from the partner (TSANetNotify.partnerNote).',
    script: `(function executeRule(current, previous) {
    new TSANetNotify().partnerNote(current);
})(current, previous);`,
})
