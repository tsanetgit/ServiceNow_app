import { Record, UiAction } from '@servicenow/sdk/core'
import { userRole } from '../roles.now'

// ⋯ Create TSANet Case on a Case Task in the CSM/FSM Configurable Workspace (#79): opens the same Create
// TSANet Case page for the task. The server (TSANetCreateCase._hostCase) uses the task's parent case, so
// the request is linked to the case, not the task: one place to look, and the case owner stays the
// partner's contact. Shared with the classic right-click action (classic-create-actions.now.ts).
export const CASE_TASK_CREATE_CONDITION = '!current.isNewRecord() && !current.parent_case.nil()'

const createFromTask = UiAction({
    $id: Now.ID['action_create_tsanet_case_from_task'],
    table: 'sn_customerservice_task',
    actionName: 'x_2256809_connect_create_from_task',
    name: 'Create TSANet Case',
    hint: "Start a TSANet collaboration with a partner for this task's case",
    roles: [userRole],
    condition: CASE_TASK_CREATE_CONDITION,
    showInsert: false,
    showUpdate: true,
    order: 900,
    client: { isClient: true },
    workspace: {
        isConfigurableWorkspace: true,
        showFormMenuButtonV2: true,
        clientScriptV2: `function onClick(g_form) {
    g_modal.showFrame({
        title: 'Create TSANet Case',
        url: '/x_2256809_connect_create_case.do?sysparm_case=' + g_form.getUniqueValue(),
        size: 'lg',
        height: '36rem'
    });
}`,
    },
})

// Case Tasks use the workspace's shared "Task Actions" layout (table task). The item's table limits it
// to Case Tasks; it sits in the ⋯ overflow menu, as on the case.
const TASK_ACTIONS_LAYOUT = '551be389b7020110ffe5ef54ce11a913'
const OVERFLOW_MENU = 1
const createFromTaskFormAction = Record({
    $id: Now.ID['form_action_create_tsanet_case_from_task'],
    table: 'sys_ux_form_action',
    data: {
        name: 'Create TSANet Case',
        table: 'sn_customerservice_task',
        action_type: 'ui_action',
        ui_action: createFromTask,
        active: true,
    },
})

const createFromTaskItem = Record({
    $id: Now.ID['form_action_item_create_tsanet_case_from_task'],
    table: 'sys_ux_form_action_layout_item',
    data: {
        name: 'Create TSANet Case',
        label: 'Create TSANet Case',
        table: 'sn_customerservice_task',
        item_type: 'action',
        action: createFromTaskFormAction,
        overflow: true,
        color: 'secondary',
        order: 900,
        active: true,
    },
})

Record({
    $id: Now.ID['form_action_item_link_task_actions'],
    table: 'sys_ux_m2m_action_layout_item',
    data: {
        ux_form_action_layout: TASK_ACTIONS_LAYOUT,
        ux_form_action_layout_item: createFromTaskItem,
        table: 'sn_customerservice_task',
        display_type: OVERFLOW_MENU,
        variant: 'secondary',
        order: 900,
        active: true,
    },
})
