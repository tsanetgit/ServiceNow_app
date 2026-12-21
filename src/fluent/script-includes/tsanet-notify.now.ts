import { ScriptInclude } from '@servicenow/sdk/core'

ScriptInclude({
    $id: Now.ID['tsanet_notify'],
    name: 'TSANetNotify',
    active: true,
    accessibleFrom: 'package_private',
    description: 'Decides who is told about TSANet activity and queues the events the notifications listen to. Never fails the caller.',
    script: Now.include('../../server/script-includes/TSANetNotify.server.js'),
})
