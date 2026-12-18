import { Record } from '@servicenow/sdk/core'

// "TSANet Cases" in the Related lists of a case in the CSM/FSM Configurable Workspace.
// The workspace reads them from the Workspace view's related list of
// sn_customerservice_case, which belongs to the CSM workspace app, so this adds our
// own entry to that list and leaves the list itself alone. Where CSM isn't installed
// the entry points at nothing and doesn't show.
const CSM_CASE_WORKSPACE_RELATED_LIST = '2e442080532230105b51ddeeff7b1225'

Record({
    $id: Now.ID['csm_case_related_list_tsanet'],
    table: 'sys_ui_related_list_entry',
    data: {
        list_id: CSM_CASE_WORKSPACE_RELATED_LIST,
        position: 19,
        related_list: 'x_2256809_connect_case.host_record',
    },
})

// The same list on the classic case form (#86), in the Case view and the default view. Both lists belong
// to the Customer Service plugin, so again only our own entries are added.
const CLASSIC_CASE_RELATED_LIST = '0656f47b4fb81110ec9d07905e72e006'
const CLASSIC_CASE_DEFAULT_RELATED_LIST = '474d2731c312310015519f2974d3aeae'

Record({
    $id: Now.ID['classic_case_related_list_tsanet'],
    table: 'sys_ui_related_list_entry',
    data: {
        list_id: CLASSIC_CASE_RELATED_LIST,
        position: 16,
        related_list: 'x_2256809_connect_case.host_record',
    },
})

Record({
    $id: Now.ID['classic_case_default_related_list_tsanet'],
    table: 'sys_ui_related_list_entry',
    data: {
        list_id: CLASSIC_CASE_DEFAULT_RELATED_LIST,
        position: 2,
        related_list: 'x_2256809_connect_case.host_record',
    },
})
