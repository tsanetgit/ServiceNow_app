import { BusinessRule, ClientScript } from '@servicenow/sdk/core'
import { ANSWERABLE, REFRESHABLE, SENDABLE } from './tsanet-case-actions.now'

// The TSANet Case's actions (notes and the rest) are workspace buttons; Accept and Reject (#65), Send
// file to partner (#73) and Refresh from TSANet (#101) are also in the classic right-click menu. On the classic form, a message points to the same record in the
// workspace: the Service Operations Workspace when the request belongs to an incident, the CSM
// workspace otherwise (#63).

// Tells the form which workspace fits the record. Display rules run for workspaces too; only the
// classic client script below reads the value.
BusinessRule({
    $id: Now.ID['br_tsanet_case_workspace_route'],
    name: 'TSANet - workspace for the classic form',
    table: 'x_2256809_connect_case',
    when: 'display',
    order: 100,
    active: true,
    description: 'Puts the workspace route that fits the TSANet Case in the scratchpad, for the classic form message.',
    script: `(function executeRule(current, previous) {
    // Found in the incident table (which includes its child tables) means an incident.
    var incident = new GlideRecord('incident');
    var isIncident = !current.host_record.nil() && incident.isValid() && incident.get(current.getValue('host_record'));
    g_scratchpad.x_2256809_tsanet_workspace = isIncident ? 'sow' : 'cwf/agent';
    // Whether the classic right-click Accept and Reject are there: the same role and condition as theirs.
    g_scratchpad.x_2256809_tsanet_answerable = gs.hasRole('x_2256809_connect.user') && (${ANSWERABLE});
    // The same for the classic Send file to partner.
    g_scratchpad.x_2256809_tsanet_sendable = gs.hasRole('x_2256809_connect.user') && (${SENDABLE});
    // The same for the classic Refresh from TSANet.
    g_scratchpad.x_2256809_tsanet_refreshable = gs.hasRole('x_2256809_connect.user') && (${REFRESHABLE});
})(current, previous);`,
})

// The same pointer on a classic case or incident form that has TSANet Cases: the message says how many
// there are and opens the record in its workspace. It doesn't name their list (#86), which only some views have. Only for
// TSANet users: others can't open TSANet Cases, so they get no count and no query runs for them. The rule
// also runs for workspace loads, where nothing reads the count.
const COUNT = `(function executeRule(current, previous) {
    if (!gs.hasRole('x_2256809_connect.user'))
        return;
    // Found in the incident table (which includes its child tables) means an incident.
    var incident = new GlideRecord('incident');
    g_scratchpad.x_2256809_tsanet_incident = incident.isValid() && incident.get(current.getUniqueValue());
    var count = new GlideAggregate('x_2256809_connect_case');
    count.addQuery('host_record', current.getUniqueValue());
    count.addAggregate('COUNT');
    count.query();
    g_scratchpad.x_2256809_tsanet_count = count.next() ? parseInt(count.getAggregate('COUNT'), 10) : 0;
})(current, previous);`

// An incident opens in the Service Operations Workspace, a case in the CSM workspace; the server says
// which, so tables that extend them get the right one.
const HOST_MESSAGE = `function onLoad() {
    var count = g_scratchpad.x_2256809_tsanet_count;
    if (!count || g_form.isNewRecord())
        return;
    var table = g_form.getTableName();
    var incident = !!g_scratchpad.x_2256809_tsanet_incident;
    var kind = incident ? 'incident' : 'case';
    var url = '/now/' + (incident ? 'sow' : 'cwf/agent') + '/record/' + table + '/' + g_form.getUniqueValue();
    g_form.addInfoMessage('This ' + kind + ' has ' + count + (count == 1 ? ' TSANet request' : ' TSANet requests') +
        '. <a href="' + url + '">Open this ' + kind + ' in the ' +
        (incident ? 'Service Operations Workspace' : 'CSM workspace') + '</a>');
}`

BusinessRule({
    $id: Now.ID['br_case_tsanet_count'],
    name: 'TSANet - count for the classic case form',
    table: 'sn_customerservice_case',
    when: 'display',
    order: 200,
    active: true,
    description: 'Puts the number of TSANet Cases linked to the case in the scratchpad, for the classic form message.',
    script: COUNT,
})

ClientScript({
    $id: Now.ID['cs_case_tsanet_pointer'],
    name: 'TSANet - requests message',
    table: 'sn_customerservice_case',
    type: 'onLoad',
    uiType: 'desktop',
    // Also on tables that extend case, which the app supports as host records.
    appliesExtended: true,
    global: true,
    active: true,
    description: 'On the classic case form, says the case has TSANet requests and links to the case in the CSM workspace.',
    script: HOST_MESSAGE,
})

BusinessRule({
    $id: Now.ID['br_incident_tsanet_count'],
    name: 'TSANet - count for the classic incident form',
    table: 'incident',
    when: 'display',
    order: 200,
    active: true,
    description: 'Puts the number of TSANet Cases linked to the incident in the scratchpad, for the classic form message.',
    script: COUNT,
})

ClientScript({
    $id: Now.ID['cs_incident_tsanet_pointer'],
    name: 'TSANet - requests message',
    table: 'incident',
    type: 'onLoad',
    uiType: 'desktop',
    // Also on tables that extend incident, which the app supports as host records.
    appliesExtended: true,
    global: true,
    active: true,
    description: 'On the classic incident form, says the incident has TSANet requests and links to it in the Service Operations Workspace.',
    script: HOST_MESSAGE,
})

// Desktop only: workspaces don't run it, so the message shows on the classic form alone.
ClientScript({
    $id: Now.ID['cs_tsanet_case_classic_pointer'],
    name: 'TSANet - open in workspace message',
    table: 'x_2256809_connect_case',
    type: 'onLoad',
    uiType: 'desktop',
    global: true,
    active: true,
    description: 'On the classic TSANet Case form, says the actions are in the workspace and links to the record there.',
    script: `function onLoad() {
    if (g_form.isNewRecord())
        return;
    var route = g_scratchpad.x_2256809_tsanet_workspace || 'cwf/agent';
    var name = route == 'sow' ? 'Service Operations Workspace' : 'CSM workspace';
    var url = '/now/' + route + '/record/x_2256809_connect_case/' + g_form.getUniqueValue();
    var items = [];
    if (g_scratchpad.x_2256809_tsanet_answerable)
        items.push('Accept', 'Reject');
    if (g_scratchpad.x_2256809_tsanet_sendable)
        items.push('Send file to partner');
    if (g_scratchpad.x_2256809_tsanet_refreshable)
        items.push('Refresh from TSANet');
    var menu = !items.length ? '' : (items.length == 1 ? items[0] + ' is' : items.slice(0, -1).join(', ') + ' and ' + items[items.length - 1] + ' are') +
        ' in the right-click menu. ';
    g_form.addInfoMessage('Notes and the other TSANet actions are in the workspace. ' + menu +
        '<a href="' + url + '">Open this TSANet Case in the ' + name + '</a>');
}`,
})
