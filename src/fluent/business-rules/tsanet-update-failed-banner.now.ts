import { BusinessRule } from '@servicenow/sdk/core'

// A red banner on a TSANet Case whose last update to TSANet failed (TSANetCaseUpdates), with the time
// and TSANet's reason, until an update succeeds. The same fields are on the form; the banner makes them hard to miss.
BusinessRule({
    $id: Now.ID['br_tsanet_case_update_failed_banner'],
    name: 'TSANet - update failed banner',
    table: 'x_2256809_connect_case',
    when: 'display',
    order: 100,
    active: true,
    condition: '!current.update_failed_at.nil()',
    description: 'Shows the last failed update to TSANet as an error message on the TSANet Case.',
    script: `(function executeRule(current, previous) {
    gs.addErrorMessage('Update to TSANet failed at ' + current.update_failed_at.getDisplayValue() + ': ' + current.getValue('update_error'));
})(current, previous);`,
})
