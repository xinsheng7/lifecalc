import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { FinanceTimeline } from '@/src/components/finance/FinanceTimeline';
import { PurchasePaymentTimeline } from '@/src/components/finance/PurchasePaymentTimeline';
import { DEFAULT_FINANCE_STATE, DEFAULT_GOALS_STATE } from '@/src/state/defaults';
import { PAYMENT_CHECKER_KEY } from '@/src/utils/purchasePaymentTimeline';

afterEach(() => {
  cleanup();
  window.localStorage.clear();
});

describe('PurchaseHistory standalone payment timeline UI', () => {
  it('prioritizes Next SPayLater -> CC window with countdown, lets user check off CC charge separately from cash Paid, and uses Card only chart labels', async () => {
    window.localStorage.setItem(PAYMENT_CHECKER_KEY, JSON.stringify([
      {
        id: 'sp-cc-1',
        name: 'AirPods',
        price: 600,
        purchasedOn: '2026-11-26',
        paymentMethod: 'spaylater_cc',
      },
      {
        id: 'direct-cc-1',
        name: 'Dinner',
        price: 120,
        purchasedOn: '2026-12-15',
        paymentMethod: 'credit_card',
      },
    ]));

    render(<PurchasePaymentTimeline todayIso="2026-11-26" />);

    // Chronologically, 14-20 Dec 2026 CC window comes first and is highlighted with countdown and moving next-step border
    const kpiCards = document.querySelectorAll('.ppt-kpi-card');
    expect(kpiCards[0]).toHaveClass('ppt-kpi-primary', 'ppt-kpi-action');
    expect(kpiCards[1]).not.toHaveClass('ppt-kpi-action');
    expect(document.querySelector('.ppt-transfer-strip')).toHaveClass('is-next-step');
    expect(document.querySelector('.ppt-batch-cash .ppt-batch-card')).not.toHaveClass('is-next-step');
    expect(kpiCards[0]).toHaveTextContent('Next card charge');
    expect(kpiCards[0]).toHaveTextContent('Next step');
    expect(kpiCards[0]).toHaveTextContent('in 18 days');
    expect(kpiCards[0]).toHaveTextContent('Linked cash bill: 3 Feb 2027');

    // Second card ("Next cash due") keeps "Credit Card bill due" on its own dedicated 3rd line
    expect(kpiCards[1].querySelector('.ppt-kpi-date-row')).toHaveTextContent('< 3 Feb 2027');
    expect(kpiCards[1].querySelector('.ppt-kpi-date-row')).toHaveTextContent('in 69 days');
    expect(kpiCards[1].querySelector('.ppt-kpi-linked')).toHaveTextContent('Credit Card bill due');

    // Monthly chart labels transfer-only month with "RM0 cash" + "Card only", supports active selection & Clear filter
    expect(screen.getByText('RM0 cash')).toBeInTheDocument();
    expect(screen.getByText('Card only')).toBeInTheDocument();
    const chartBars = document.querySelectorAll('.ppt-bar-item');
    const tagSlots = document.querySelectorAll('.ppt-bar-tag-slot');
    expect(tagSlots.length).toBe(chartBars.length);

    fireEvent.click(chartBars[0]);
    expect(chartBars[0]).toHaveClass('is-selected');
    expect(screen.getByText('Showing only:')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Clear filter' }));
    expect(chartBars[0]).not.toHaveClass('is-selected');
    expect(screen.queryByText('Showing only:')).not.toBeInTheDocument();

    // Billing dates pill shows compact rule & Edit badge without middle dots
    const billingBtn = screen.getByRole('button', { name: /Billing dates:/i });
    expect(billingBtn).toHaveTextContent('SPayLater 20th');
    expect(billingBtn).toHaveTextContent('Stmt 13th → Due 3rd');

    // Rendered timeline contains no middle-dot separators
    expect(document.body.textContent).not.toContain('·');

    // Transfer strip and month header show explicit SPayLater context as structured chips without middle dots
    expect(screen.getByText('SPayLater → CC: RM600.00')).toBeInTheDocument();
    const zeroCashHeader = screen.getByText('RM0.00 cash due');
    expect(zeroCashHeader).toHaveClass('is-zero');
    const decTransferStrip = document.querySelector('.ppt-transfer-strip');
    expect(decTransferStrip).toHaveTextContent('14–20 Dec 2026');
    expect(decTransferStrip).not.toHaveTextContent('SPayLater → CC');
    expect(decTransferStrip).toHaveTextContent('1 item');
    expect(decTransferStrip).toHaveTextContent('Bought 26 Nov 2026');
    const decInfoBtn = within(decTransferStrip as HTMLElement).getByRole('button', { name: 'Transfer schedule for 14–20 Dec 2026' });
    fireEvent.click(decInfoBtn);
    expect(decInfoBtn).toHaveAttribute('aria-expanded', 'true');
    expect(decTransferStrip).toHaveTextContent('Please pay SPayLater with your CC by 20 Dec 2026.');
    expect(decTransferStrip).toHaveTextContent(
      'This CC amount moves to your 13 Jan 2027 statement and will actually be paid by 3 Feb 2027.',
    );
    expect(decTransferStrip!.querySelectorAll('.ppt-tip-date')).toHaveLength(3);
    expect(screen.getByText('No cash yet')).toBeInTheDocument();
    const chargeButton = screen.getByRole('checkbox', { name: 'Mark AirPods payment 1 of 1 as charged to card' });
    expect(chargeButton).not.toBeChecked();
    expect(chargeButton).toHaveAttribute('title', 'Mark charged to card');
    expect(chargeButton.closest('.ppt-event-left')).not.toBeNull();
    expect(chargeButton.closest('.ppt-event-right')).toBeNull();
    const payButton = screen.getByRole('checkbox', { name: 'Mark AirPods payment 1 of 1 as paid' });
    expect(payButton).not.toBeChecked();
    expect(payButton.closest('.ppt-event-left')).not.toBeNull();
    expect(payButton.closest('.ppt-event-right')).toBeNull();
    const febCashCard = document.querySelector('.ppt-batch-cash .ppt-batch-card');
    expect(febCashCard).toHaveTextContent('< 3 Feb 2027');
    expect(febCashCard!.querySelector('.ppt-batch-header .ppt-badge')).toHaveTextContent('Cash due (Jan 2027 bill)');
    const febInfoBtn = within(febCashCard as HTMLElement).getByRole('button', { name: 'Credit Card bill due details for 3 Feb 2027' });
    fireEvent.click(febInfoBtn);
    expect(febInfoBtn).toHaveAttribute('aria-expanded', 'true');
    expect(febCashCard).toHaveTextContent(
      'This bill was created from your 13 Jan 2027 statement. Please pay the actual bill amount by 3 Feb 2027.',
    );
    expect(febCashCard!.querySelector('.ppt-tip-date.is-neutral')).toHaveTextContent('13 Jan 2027');
    expect(febCashCard!.querySelector('.ppt-tip-date.is-cash')).toHaveTextContent('3 Feb 2027');
    expect(febCashCard).not.toHaveTextContent('Pay Feb 2027');
    expect(febCashCard).not.toHaveTextContent('Charge to card');
    expect(febCashCard).not.toHaveTextContent('Deferred via SPayLater → CC');
    fireEvent.click(chargeButton);

    // Completed banner enters leaving sweep/collapse state immediately without blocking KPI updates or keeping duplicate interactive checkboxes
    expect(document.querySelector('.ppt-month-group.is-leaving .ppt-leave-card')).not.toBeNull();
    expect(screen.queryAllByRole('checkbox', { name: 'Mark AirPods payment 1 of 1 as charged to card' })).toHaveLength(0);

    // After marking CC charged, cash due remains RM720.00 (not paid in cash yet), and cash card moves to primary!
    await waitFor(() => {
      const updatedKpis = document.querySelectorAll('.ppt-kpi-card');
      expect(updatedKpis[0]).toHaveTextContent('Next cash due');
      expect(updatedKpis[0]).toHaveClass('ppt-kpi-action');
      expect(updatedKpis[1]).not.toHaveClass('ppt-kpi-action');
      expect(updatedKpis[2]).toHaveTextContent('RM720.00');
      expect(document.querySelector('.ppt-month-group.is-leaving')).toBeNull();
    });
    expect(document.querySelector('.ppt-batch-cash .ppt-batch-card')).toHaveClass('is-next-step');

    // Clean charged provenance chip without numbered steps or middle dots, plus plain text metadata
    const updatedCashCard = document.querySelector('.ppt-batch-cash .ppt-batch-card');
    expect(updatedCashCard).toHaveTextContent('✓ Charged');
    expect(updatedCashCard).toHaveTextContent('This bill was created from your 13 Jan 2027 statement.');
    expect(updatedCashCard).toHaveTextContent('Bought 26 Nov 2026');
    expect(updatedCashCard!.querySelectorAll('.ppt-meta-chip')).toHaveLength(1); // "✓ Charged" on row; month shown in red pill badge in header

    // Toggling "Show completed" displays the completed transfer strip with checked toggle button and supports undo
    fireEvent.click(screen.getByRole('checkbox', { name: 'Show completed' }));
    const undoChargeButton = screen.getByRole('checkbox', { name: 'Mark AirPods payment 1 of 1 as charged to card' });
    expect(undoChargeButton).toBeChecked();
    expect(undoChargeButton).toHaveAttribute('title', 'Charged to card (click to undo)');
    fireEvent.click(undoChargeButton);
    await waitFor(() => {
      const revertedKpis = document.querySelectorAll('.ppt-kpi-card');
      expect(revertedKpis[0]).toHaveTextContent('Next card charge');
    });
    expect(screen.getByRole('checkbox', { name: 'Mark AirPods payment 1 of 1 as charged to card' })).not.toBeChecked();
  });

  it('adds SPayLater -> CC and direct CC check items in Payment Timeline (individual) without touching Purchase History records', async () => {
    const onFinanceChange = vi.fn().mockResolvedValue(true);
    const confirmSpy = vi.spyOn(window, 'confirm');

    try {
      render(<FinanceTimeline finance={DEFAULT_FINANCE_STATE} goals={DEFAULT_GOALS_STATE} onChange={onFinanceChange} />);

      expect(screen.getByRole('tab', { name: 'Planned Purchases' })).toBeInTheDocument();
      expect(screen.getByRole('tab', { name: 'Purchase History' })).toBeInTheDocument();
      const paymentTimelineTab = screen.getByRole('tab', { name: /Payment Timeline \(individual\)/i });
      expect(paymentTimelineTab).toBeInTheDocument();

      fireEvent.click(paymentTimelineTab);
      const timelinePanel = screen.getByRole('tabpanel', { name: /Payment Timeline \(individual\)/i });
      expect(within(timelinePanel).getByText('Standalone payment checker')).toBeInTheDocument();

      fireEvent.click(within(timelinePanel).getAllByRole('button', { name: '+ Add check item' })[0]);
      const dialog = screen.getByRole('dialog', { name: 'Add payment check' });

      fireEvent.change(within(dialog).getByLabelText('Item name'), { target: { value: 'AirPods' } });
      fireEvent.change(within(dialog).getByLabelText('Amount (RM)'), { target: { value: '600' } });
      fireEvent.change(within(dialog).getByLabelText('Purchase date'), { target: { value: '2026-11-26' } });
      fireEvent.change(within(dialog).getByLabelText('Payment method'), { target: { value: 'spaylater_cc' } });

      expect(within(dialog).getByText(/Payment schedule preview/i)).toBeInTheDocument();
      expect(dialog).toHaveTextContent('20 Dec 2026');
      expect(dialog).toHaveTextContent('14–20 Dec 2026');
      expect(dialog).toHaveTextContent('13 Jan 2027');
      expect(dialog).toHaveTextContent('3 Feb 2027');

      fireEvent.click(within(dialog).getByRole('button', { name: 'Add to timeline' }));
      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());

      fireEvent.click(within(timelinePanel).getByRole('button', { name: '+ Add check item' }));
      const dialog2 = screen.getByRole('dialog', { name: 'Add payment check' });
      fireEvent.change(within(dialog2).getByLabelText('Item name'), { target: { value: 'Dinner' } });
      fireEvent.change(within(dialog2).getByLabelText('Amount (RM)'), { target: { value: '120' } });
      fireEvent.change(within(dialog2).getByLabelText('Purchase date'), { target: { value: '2026-12-15' } });
      fireEvent.change(within(dialog2).getByLabelText('Payment method'), { target: { value: 'credit_card' } });
      fireEvent.click(within(dialog2).getByRole('button', { name: 'Add to timeline' }));
      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());

      expect(within(timelinePanel).getAllByText('14–20 Dec 2026').length).toBeGreaterThanOrEqual(2);
      expect(within(timelinePanel).getAllByText('Credit Card bill due').length).toBeGreaterThanOrEqual(1);
      expect(within(timelinePanel).getAllByText('< 3 Feb 2027').length).toBeGreaterThanOrEqual(2);
      expect(within(timelinePanel).getAllByText('RM720.00').length).toBeGreaterThanOrEqual(2);
      expect(within(timelinePanel).getByText('Dinner')).toBeInTheDocument();
      expect(paymentTimelineTab).toHaveTextContent('1 bill');

      // Manage items drawer lets user search, inline-edit, and delete any added item in one place
      fireEvent.click(within(timelinePanel).getByRole('button', { name: 'Manage items (2)' }));
      const manageDialog = screen.getByRole('dialog', { name: 'Manage payment items' });
      expect(manageDialog).toHaveTextContent('2 items');
      expect(manageDialog).toHaveTextContent('RM720.00 total');
      fireEvent.click(within(manageDialog).getByRole('button', { name: 'Edit Dinner' }));
      const inlineForm = within(manageDialog).getByRole('form', { name: 'Edit Dinner' });
      fireEvent.change(within(inlineForm).getByLabelText('Item name'), { target: { value: 'Steak Dinner' } });
      fireEvent.change(within(inlineForm).getByLabelText('Amount (RM)'), { target: { value: '150' } });
      fireEvent.click(within(inlineForm).getByRole('button', { name: 'Save changes' }));
      await waitFor(() => expect(within(manageDialog).queryByRole('form', { name: 'Edit Dinner' })).not.toBeInTheDocument());
      expect(within(manageDialog).getByText('Steak Dinner')).toBeInTheDocument();
      expect(within(manageDialog).getByText('RM750.00')).toBeInTheDocument();
      fireEvent.click(within(manageDialog).getByRole('button', { name: 'Done' }));
      await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Manage payment items' })).not.toBeInTheDocument());
      expect(within(timelinePanel).getByText('Steak Dinner')).toBeInTheDocument();

      // Restore Dinner 120 via Manage drawer before payment confirmation check
      fireEvent.click(within(timelinePanel).getByRole('button', { name: 'Manage items (2)' }));
      const manageDialogRestore = screen.getByRole('dialog', { name: 'Manage payment items' });
      fireEvent.click(within(manageDialogRestore).getByRole('button', { name: 'Edit Steak Dinner' }));
      const inlineFormRestore = within(manageDialogRestore).getByRole('form', { name: 'Edit Steak Dinner' });
      fireEvent.change(within(inlineFormRestore).getByLabelText('Item name'), { target: { value: 'Dinner' } });
      fireEvent.change(within(inlineFormRestore).getByLabelText('Amount (RM)'), { target: { value: '120' } });
      fireEvent.click(within(inlineFormRestore).getByRole('button', { name: 'Save changes' }));
      await waitFor(() => expect(within(manageDialogRestore).queryByRole('form', { name: 'Edit Steak Dinner' })).not.toBeInTheDocument());
      fireEvent.click(within(manageDialogRestore).getByRole('button', { name: 'Done' }));

      // Clicking "Mark paid" while card charge is still pending prompts confirmation
      confirmSpy.mockReturnValueOnce(false);
      fireEvent.click(within(timelinePanel).getByRole('checkbox', { name: 'Mark AirPods payment 1 of 1 as paid' }));
      expect(confirmSpy).toHaveBeenCalledWith(expect.stringContaining('hasn’t been marked as charged to Credit Card yet'));
      expect(within(timelinePanel).getByRole('checkbox', { name: 'Mark AirPods payment 1 of 1 as paid' })).not.toBeChecked();

      confirmSpy.mockReturnValueOnce(true);
      fireEvent.click(within(timelinePanel).getByRole('checkbox', { name: 'Mark AirPods payment 1 of 1 as paid' }));
      expect(within(timelinePanel).getAllByText('RM120.00').length).toBeGreaterThanOrEqual(1);

      // Show completed allows undoing paid state
      fireEvent.click(within(timelinePanel).getByRole('checkbox', { name: 'Show completed' }));
      const undoPaidBtn = within(timelinePanel).getByRole('checkbox', { name: 'Mark AirPods payment 1 of 1 as paid' });
      expect(undoPaidBtn).toBeChecked();
      expect(undoPaidBtn).toHaveAttribute('title', 'Paid (click to undo)');
      fireEvent.click(undoPaidBtn);
      expect(within(timelinePanel).getAllByText('RM720.00').length).toBeGreaterThanOrEqual(1);

      expect(onFinanceChange).not.toHaveBeenCalled();
      fireEvent.click(screen.getByRole('tab', { name: 'Purchase History' }));
      const historyPanel = screen.getByRole('tabpanel', { name: 'Purchase History' });
      expect(within(historyPanel).queryByRole('tab', { name: 'Records' })).not.toBeInTheDocument();
      expect(within(historyPanel).getByText('No purchases recorded yet.')).toBeInTheDocument();
    } finally {
      confirmSpy.mockRestore();
    }
  });

  it('uses the actions menu for editing/deleting with scope confirmation and updates Billing dates cleanly', async () => {
    window.localStorage.setItem(PAYMENT_CHECKER_KEY, JSON.stringify([
      {
        id: 'sp-1',
        name: 'Desk lamp',
        price: 300,
        purchasedOn: '2026-11-08',
        paymentMethod: 'spaylater',
        installmentMonths: 3,
      },
    ]));
    const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(true);

    try {
      render(<FinanceTimeline finance={DEFAULT_FINANCE_STATE} goals={DEFAULT_GOALS_STATE} onChange={vi.fn().mockResolvedValue(true)} />);
      fireEvent.click(screen.getByRole('tab', { name: /Payment Timeline \(individual\)/i }));
      const timelinePanel = screen.getByRole('tabpanel', { name: /Payment Timeline \(individual\)/i });

      // Default calendar_month mode: Nov 8 -> first due 20 Dec 2026, rendered with the unified batch card layout
      expect(within(timelinePanel).getAllByText('< 20 Dec 2026').length).toBeGreaterThanOrEqual(2);
      expect(within(timelinePanel).getAllByText('SPayLater bill due').length).toBeGreaterThanOrEqual(1);
      expect(within(timelinePanel).getAllByText('1 item').length).toBeGreaterThanOrEqual(1);
      expect(within(timelinePanel).getByRole('checkbox', { name: 'Mark Desk lamp payment 1 of 3 as paid' })).not.toBeChecked();

      // Billing dates button clearly labeled with Edit
      const billingBtn = within(timelinePanel).getByRole('button', { name: /Billing dates:/i });
      expect(billingBtn).toHaveTextContent('Edit');
      fireEvent.click(billingBtn);

      const cycleDrawer = screen.getByRole('dialog', { name: 'Billing cycle settings' });
      fireEvent.change(within(cycleDrawer).getByLabelText('SPayLater billing cycle'), { target: { value: 'cutoff_day' } });
      fireEvent.click(within(cycleDrawer).getByRole('button', { name: 'Save cycle' }));
      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
      expect(within(timelinePanel).getAllByText('< 20 Nov 2026').length).toBeGreaterThanOrEqual(2);

      // Open ⋯ actions menu on first installment and edit
      const actionTriggers = within(timelinePanel).getAllByRole('button', { name: 'Actions for Desk lamp' });
      fireEvent.click(actionTriggers[0]);
      fireEvent.click(within(timelinePanel).getByRole('menuitem', { name: 'Edit purchase plan' }));

      const editDialog = screen.getByRole('dialog', { name: 'Edit payment check' });
      fireEvent.change(within(editDialog).getByLabelText('Amount (RM)'), { target: { value: '450' } });
      fireEvent.click(within(editDialog).getByRole('button', { name: 'Save changes' }));
      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
      expect(within(timelinePanel).getAllByText('RM150.00').length).toBeGreaterThanOrEqual(2);

      // Open ⋯ actions menu and delete all 3 installments with clear scope confirmation
      fireEvent.click(within(timelinePanel).getAllByRole('button', { name: 'Actions for Desk lamp' })[0]);
      fireEvent.click(within(timelinePanel).getByRole('menuitem', { name: 'Delete all 3 installments' }));
      expect(confirmSpy).toHaveBeenCalledWith(expect.stringContaining('all 3 installments (RM450.00 total)'));
      expect(within(timelinePanel).getByText('No payment checks yet')).toBeInTheDocument();
    } finally {
      confirmSpy.mockRestore();
    }
  });

  it('compresses repeated batch dates into multi-item card headers and keeps child rows clean', () => {
    window.localStorage.setItem(PAYMENT_CHECKER_KEY, JSON.stringify([
      {
        id: 'xm6',
        name: 'XM6',
        price: 1250,
        purchasedOn: '2026-11-11',
        paymentMethod: 'spaylater_cc',
        installmentMonths: 3,
      },
      {
        id: 'machine1',
        name: 'machine1',
        price: 80,
        purchasedOn: '2026-12-12',
        paymentMethod: 'spaylater_cc',
        installmentMonths: 3,
      },
    ]));

    render(<PurchasePaymentTimeline todayIso="2026-11-26" />);

    // Single-item (Dec 2026) and multi-item (Jan 2027) transfer cards use the exact same header + nested row layout
    const transferCards = document.querySelectorAll('.ppt-transfer-strip');
    expect(transferCards.length).toBeGreaterThanOrEqual(2);
    expect(transferCards[0].querySelector('.ppt-transfer-strip-head')).toHaveTextContent('14–20 Dec 2026');
    expect(transferCards[0].querySelector('.ppt-transfer-strip-head')).toHaveTextContent('1 item');
    expect(transferCards[0].querySelectorAll('.ppt-event-list .ppt-event-row')).toHaveLength(1);

    const janTransferCard = transferCards[1];
    const multiTransferHead = janTransferCard.querySelector('.ppt-transfer-strip-head');
    expect(multiTransferHead).toHaveTextContent('14–20 Jan 2027');
    expect(multiTransferHead).toHaveTextContent('Please pay SPayLater with your CC by 20 Jan 2027.');
    expect(multiTransferHead).toHaveTextContent(
      'This CC amount moves to your 13 Feb 2027 statement and will actually be paid by 3 Mar 2027.',
    );
    expect(multiTransferHead).toHaveTextContent('2 items');

    const transferRows = janTransferCard.querySelectorAll('.ppt-event-list .ppt-event-row');
    expect(transferRows).toHaveLength(2);
    expect(transferRows[0]).toHaveTextContent('Bought 11 Nov 2026');
    expect(transferRows[0]).not.toHaveTextContent('Rolls to');
    expect(transferRows[0]).not.toHaveTextContent('Pay cash');

    // Single-item (Feb 2027) and multi-item (Mar 2027) cash cards use the exact same header + nested row layout
    const cashCards = document.querySelectorAll('.ppt-batch-cash .ppt-batch-card');
    expect(cashCards.length).toBeGreaterThanOrEqual(2);
    expect(cashCards[0].querySelector('.ppt-batch-header')).toHaveTextContent(
      'This bill was created from your 13 Jan 2027 statement. Please pay the actual bill amount by 3 Feb 2027.',
    );
    expect(cashCards[0].querySelector('.ppt-batch-header')).toHaveTextContent('1 item');
    expect(cashCards[0].querySelectorAll('.ppt-event-list .ppt-event-row')).toHaveLength(1);

    const marCashCard = cashCards[1];
    expect(marCashCard.querySelector('.ppt-batch-header')).toHaveTextContent('< 3 Mar 2027');
    expect(marCashCard.querySelector('.ppt-batch-header .ppt-badge')).toHaveTextContent('Cash due (Feb 2027 bill)');
    expect(marCashCard.querySelector('.ppt-batch-header')).toHaveTextContent(
      'This bill was created from your 13 Feb 2027 statement. Please pay the actual bill amount by 3 Mar 2027.',
    );
    expect(marCashCard).not.toHaveTextContent('Pay Mar 2027');
    expect(marCashCard).not.toHaveTextContent('Deferred via SPayLater → CC');

    const cashRows = marCashCard.querySelectorAll('.ppt-event-list .ppt-event-row');
    expect(cashRows).toHaveLength(2);
    expect(cashRows[0]).toHaveTextContent('Bought 11 Nov 2026');
    expect(cashRows[0]).not.toHaveTextContent('Charge to card');
    expect(cashRows[0]).not.toHaveTextContent('Statement');
  });
});
