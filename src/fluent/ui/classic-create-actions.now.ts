import { UiAction } from '@servicenow/sdk/core'
import { userRole } from '../roles.now'
import { CASE_CREATE_CONDITION } from './create-tsanet-case-action.now'
import { INCIDENT_CREATE_CONDITION } from './sow-incident-action.now'
import { CASE_TASK_CREATE_CONDITION } from './case-task-create-action.now'

// The classic UI's way to start a TSANet request (#65): an item in the right-click menu of the classic
// case and incident forms, opening the same Create TSANet Case page in a classic dialog. They are
// separate from the workspace actions (create-tsanet-case-action.now.ts, sow-incident-action.now.ts):
// on the PDI, the classic UI didn't show the workspace actions even with their classic settings on,
// while a classic-only action showed. Each pair uses the same role (userRole) and the same condition
// constant, exported by the workspace action's file.

UiAction({
    $id: Now.ID['action_classic_create_tsanet_case'],
    table: 'sn_customerservice_case',
    actionName: 'x_2256809_connect_classic_create_case',
    name: 'Create TSANet Case',
    hint: 'Start a TSANet collaboration with a partner for this case',
    roles: [userRole],
    condition: CASE_CREATE_CONDITION,
    showInsert: false,
    showUpdate: true,
    order: 900,
    form: { showContextMenu: true },
    client: { isClient: true, onClick: 'x2256809CreateTsanetCase()' },
    script: `function x2256809CreateTsanetCase() {
    var dialog = new GlideModal('x_2256809_create_case', false, 'modal-lg');
    dialog.setTitle('Create TSANet Case');
    dialog.renderWithContent('<iframe src="/x_2256809_connect_create_case.do?sysparm_case=' + g_form.getUniqueValue() +
        '" style="width:100%;height:36rem;border:0"></iframe>');
}`,
})

UiAction({
    $id: Now.ID['action_classic_tsanet_request'],
    table: 'incident',
    actionName: 'x_2256809_connect_classic_tsanet_request',
    name: 'Create TSANet Request',
    hint: 'Start a TSANet collaboration with a partner for this incident',
    roles: [userRole],
    condition: INCIDENT_CREATE_CONDITION,
    showInsert: false,
    showUpdate: true,
    order: 1100,
    form: { showContextMenu: true },
    client: { isClient: true, onClick: 'x2256809TsanetRequest()' },
    script: `function x2256809TsanetRequest() {
    var dialog = new GlideModal('x_2256809_create_case', false, 'modal-lg');
    dialog.setTitle('Create TSANet Request');
    dialog.renderWithContent('<iframe src="/x_2256809_connect_create_case.do?sysparm_case=' + g_form.getUniqueValue() +
        '" style="width:100%;height:36rem;border:0"></iframe>');
}`,
})

// The same on a classic Case Task form (#79): the page uses the task's parent case.
UiAction({
    $id: Now.ID['action_classic_create_from_task'],
    table: 'sn_customerservice_task',
    actionName: 'x_2256809_connect_classic_from_task',
    name: 'Create TSANet Case',
    hint: "Start a TSANet collaboration with a partner for this task's case",
    roles: [userRole],
    condition: CASE_TASK_CREATE_CONDITION,
    showInsert: false,
    showUpdate: true,
    order: 900,
    form: { showContextMenu: true },
    client: { isClient: true, onClick: 'x2256809CreateFromTask()' },
    script: `function x2256809CreateFromTask() {
    var dialog = new GlideModal('x_2256809_create_case', false, 'modal-lg');
    dialog.setTitle('Create TSANet Case');
    dialog.renderWithContent('<iframe src="/x_2256809_connect_create_case.do?sysparm_case=' + g_form.getUniqueValue() +
        '" style="width:100%;height:36rem;border:0"></iframe>');
}`,
})
