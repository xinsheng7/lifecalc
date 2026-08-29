import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { SelectInput } from '@/src/components/common/SelectInput';

describe('shared controls', () => {
  it('connects select hints to the control', () => {
    render(
      <SelectInput
        id="currency"
        label="Currency"
        value="MYR"
        options={[{ value: 'MYR', label: 'Ringgit' }]}
        onChange={vi.fn()}
        hint="Used for trip expenses"
      />,
    );
    expect(screen.getByLabelText('Currency')).toHaveAccessibleDescription('Used for trip expenses');
  });
});
