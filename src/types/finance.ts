export interface CashHolding {
  id: string;
  name: string;
  balance: number;
  annualRatePercent: number;
  isEpf: boolean;
  fixedDepositTenureMonths: number | null;
}

export interface Purchase {
  name: string;
  price: number;
  paymentMode: 'cash' | 'installment';
  downPayment: number;
  monthlyPayment: number;
  installmentMonths: number;
}

export type ProjectionPeriod =
  | '1month'
  | '3months'
  | '6months'
  | '9months'
  | '10months'
  | '1year'
  | '3years'
  | '5years';

export interface FinanceState {
  holdings: CashHolding[];
  includeEpf: boolean;
  purchase: Purchase;
  projectionPeriod: ProjectionPeriod;
}
