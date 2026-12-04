import { Acl, ScriptInclude } from '@servicenow/sdk/core'
import { userRole } from '../roles.now'

ScriptInclude({
    $id: Now.ID['tsanet_information'],
    name: 'TSANetInformation',
    apiName: 'x_2256809_connect.TSANetInformation',
    active: true,
    // Called from the workspace through GlideAjax, like TSANetInbound: the execute ACL below
    // limits it to the app's user role.
    accessibleFrom: 'public',
    clientCallable: true,
    description: 'Request information, Send information and Close request on a TSANet Case, called through GlideAjax.',
    script: Now.include('../../server/script-includes/TSANetInformation.server.js'),
})

// The same users as the Request information, Send information and Close request actions.
Acl({
    $id: Now.ID['acl_tsanet_information_execute'],
    type: 'client_callable_script_include',
    name: 'x_2256809_connect.TSANetInformation',
    operation: 'execute',
    roles: [userRole],
})
