import { Pressable, Icon } from '@loom/primitives';

export interface CopyInvoiceLinkProps {
  copied?: boolean;
  onPress?: () => void;
}

export const loom = { id: 'cmp_copy_invoice_link', version: '1.0.0' } as const;

export function CopyInvoiceLink({ copied = false, onPress }: CopyInvoiceLinkProps) {
  return (
    <Pressable
      label={copied ? 'Invoice link copied' : 'Copy full BTCPay invoice link'}
      onPress={onPress}
      width={28}
      height={36}
      align="center"
      justify="center"
    >
      <Icon name={copied ? 'check' : 'copy'} size={13} color={copied ? 'accent' : 'textMuted'} />
    </Pressable>
  );
}
