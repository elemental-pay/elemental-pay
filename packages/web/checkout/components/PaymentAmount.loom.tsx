import { VStack, HStack, Text } from '@loom/primitives';

export interface PaymentAmountProps {
  amount: string;
  symbol?: string;
  unit?: string;
  equivalent?: string;
  compact?: boolean;
}

export const loom = { id: 'cmp_payment_amount', version: '1.0.0' } as const;

export function PaymentAmount({ amount, equivalent, symbol, unit, compact = false }: PaymentAmountProps) {
  return (
    <VStack width="fill" align="center" gap={compact ? 1 : 2}>
      <HStack justify="center" align="center" gap={1}>
        {symbol && <Text typography="receiptAmount" lines={1}>{symbol}</Text>}
        <Text typography="receiptAmount" lines={1} align="center">{amount}</Text>
        {unit && <Text typography="equivalent" color="textMuted" lines={1}>{unit}</Text>}
      </HStack>
      {equivalent && <Text typography="equivalent" color="textMuted" align="center" lines={1}>{equivalent}</Text>}
    </VStack>
  );
}
