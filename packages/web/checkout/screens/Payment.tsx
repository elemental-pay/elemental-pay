import type { ReactNode } from 'react';
import { tokens } from '../tokens';
import { HStack, VStack, Text, Icon, Pressable, ThemeProvider } from '@loom/primitives';
import { CloseButton, PrivacyLabel } from '../components/CounterUI';
import { TillAction } from '../components/TillAction.loom';
import { PaymentAmount } from '../components/PaymentAmount.loom';
import { PrivacyBadge } from '../components/PrivacyBadge.loom';
import { TillBrand } from '../components/TillBrand.loom';
import { CopyInvoiceLink } from '../components/CopyInvoiceLink.loom';

export interface PaymentProps {
  amount: string;
  equivalent: string;
  bitcoin?: boolean;
  network?: string;
  onClose?: () => void;
  invoiceLink?: string;
  copiedInvoiceLink?: boolean;
  onCopyInvoiceLink?: (link: string) => void;
}

type PaymentHeaderProps = Pick<
  PaymentProps,
  'network' | 'onClose' | 'invoiceLink' | 'copiedInvoiceLink' | 'onCopyInvoiceLink'
> & { share?: boolean; onShare?: () => void };

function PaymentHeader({
  network,
  share,
  onShare,
  onClose,
  invoiceLink,
  copiedInvoiceLink,
  onCopyInvoiceLink,
}: PaymentHeaderProps) {
  return (
    <HStack align="center" justify="spaceBetween">
      <TillBrand />
      <HStack gap={3} align="center">
        {network && (
          <Text typography="network" color="warning">
            {network}
          </Text>
        )}
        {invoiceLink && (
          <CopyInvoiceLink
            copied={copiedInvoiceLink}
            onPress={() => onCopyInvoiceLink?.(invoiceLink)}
          />
        )}
        {share && <Pressable label="Share payment request" width={36} height={44} align="center" justify="center" onPress={onShare}>
          <Icon name="share" size={16} />
        </Pressable>}
        <CloseButton onPress={onClose} />
      </HStack>
    </HStack>
  );
}

interface PaymentRequestProps extends PaymentProps {
  paymentMethodLabel?: string;
  ticket?: string;
  onViewBill?: () => void;
  qrSize?: number;
  address: string;
  addressExpanded?: boolean;
  addressCopied?: boolean;
  onToggleAddress?: () => void;
  onCopyAddress?: (address: string) => void;
  /** The host supplies its vector QR renderer; the screen owns the layout. */
  qrCode: ReactNode;
  standardQR?: boolean;
  countdownLabel?: string;
  onPrivacyHelp?: () => void;
  onDarkQR?: () => void;
  onStandardQR?: () => void;
  onShare?: () => void;
}

function PaymentCountdown({ clock }: { clock: string }) {
  const [minutes, seconds] = clock.split(':').map(Number);
  const hue = 74 * Math.max(0, Math.min(1, (minutes * 60 + seconds) / 900));
  // Native countdown uses HSV with 70% saturation and full brightness.
  const channel = (n: number) => {
    const k = (n + hue / 60) % 6;
    return Math.round(255 * (1 - 0.7 * Math.max(0, Math.min(k, 4 - k, 1))));
  };
  const rgb = [channel(5), channel(3), channel(1)];
  const tint = '#' + rgb.map(value => value.toString(16).padStart(2, '0')).join('');

  const color = {
    ...tokens.color,
    countdownInk: tint,
    countdownSurface: `rgba(${rgb.join(',')},0.12)`,
  };
  return (
    <ThemeProvider value={{ ...tokens, space: tokens.spacing, color }}>
      <HStack gap={2} padding={{ left: 3, right: 3, top: 1, bottom: 1 }}
        align="center" cornerRadius="full" background="countdownSurface">
        <Icon name="dot" size={5} color="countdownInk" />
        <Text typography="caption">Awaiting payment</Text>
        <Text typography="caption" color="countdownInk">{`·  ${clock}`}</Text>
      </HStack>
    </ThemeProvider>
  );
}

export function PaymentRequest({
  amount,
  equivalent,
  bitcoin = false,
  network,
  invoiceLink,
  copiedInvoiceLink,
  onCopyInvoiceLink,
  paymentMethodLabel,
  ticket,
  onViewBill,
  qrSize = 320,
  address,
  addressExpanded = false,
  addressCopied = false,
  onToggleAddress,
  onCopyAddress,
  qrCode,
  standardQR = false,
  countdownLabel,
  onPrivacyHelp,
  onClose,
  onDarkQR,
  onStandardQR,
  onShare,
}: PaymentRequestProps) {
  const grouped = address.match(/.{1,4}/g)?.join(' ') ?? '';
  const addressWidth = qrSize - 36;
  const capacity = Math.floor(addressWidth / (tokens.typography.address.fontSize * 0.6));
  const count = Math.floor((capacity - 1) / 10) * 4;
  const groups = (s: string) => s.match(/.{1,4}/g) ?? [];
  const runs = grouped.length <= capacity ? groups(address)
    : [...groups(address.slice(0, count)), '…', ...groups(address.slice(-count))];
  return (
    <VStack width={390} padding={4} gap={3}>
      <PaymentHeader
        network={network}
        share
        onShare={onShare}
        onClose={onClose}
        invoiceLink={invoiceLink}
        copiedInvoiceLink={copiedInvoiceLink}
        onCopyInvoiceLink={onCopyInvoiceLink}
      />
      {ticket && <Pressable label="View bill details" onPress={onViewBill} align="center" justify="center" gap={1}>
        <Text typography="description">{ticket}</Text>
        <Icon name="chevron-right" size={12} color="textMuted" />
      </Pressable>}
      <PaymentAmount symbol={amount.startsWith('$') ? '$' : undefined} amount={amount.replace(/^\$/, '')} equivalent={equivalent} />
      {paymentMethodLabel ? (
        <Text typography="caption" color="textMuted" align="center">
          {paymentMethodLabel}
        </Text>
      ) : null}
      <VStack gap={2} align="center">
        <VStack width={qrSize} gap={1}>
          <Pressable width="fill" align="center" label={standardQR ? 'Switch to green gradient' : 'Switch to black on white'}
            onPress={standardQR ? onDarkQR : onStandardQR}>
            {qrCode}
          </Pressable>
          <HStack width={qrSize} align="center" gap={1}>
            <Pressable label={addressCopied ? 'Copied' : 'Copy full address'} onPress={() => onCopyAddress?.(address)}
              width={addressWidth} align="center" justify="start" height={addressExpanded ? "hugging" : 44}>
              {addressCopied || addressExpanded ? (
                <Text typography="address" color={addressCopied ? 'accent' : 'textPrimary'}>{addressCopied ? 'Copied' : grouped}</Text>
              ) : (
                <HStack width="fill" justify="spaceBetween">
                  {runs.map((part, index) => <Text key={index} typography="address" color="textPrimary">{part}</Text>)}
                </HStack>
              )}
            </Pressable>
            <Pressable label={addressExpanded ? 'Hide full address' : 'Show full address'} onPress={onToggleAddress}
              width={32} height={44} align="center" justify="center">
              <Icon name={addressExpanded ? 'chevron-up' : 'chevron-down'} size={12} color="textMuted" />
            </Pressable>
          </HStack>
        </VStack>
      </VStack>
      <VStack width="fill" align="center" gap={1}>
        <PaymentCountdown clock={countdownLabel ?? '15:00'} />
        {!paymentMethodLabel && <PrivacyBadge bitcoin={bitcoin} onHelp={onPrivacyHelp} />}
      </VStack>
      {ticket && <TillAction label="View bill" primary={false} onPress={onViewBill} />}
    </VStack>
  );
}

interface PaymentReceiptProps extends PaymentProps {
  onNextCustomer?: () => void;
  onShare?: () => void;
}

export function PaymentReceipt({
  amount,
  equivalent,
  bitcoin = false,
  network,
  invoiceLink,
  copiedInvoiceLink,
  onCopyInvoiceLink,
  onClose,
  onNextCustomer,
  onShare,
}: PaymentReceiptProps) {
  return (
    <VStack width={390} padding={7} gap={6}>
      <PaymentHeader
        network={network}
        onClose={onClose}
        invoiceLink={invoiceLink}
        copiedInvoiceLink={copiedInvoiceLink}
        onCopyInvoiceLink={onCopyInvoiceLink}
      />
      <VStack width="fill" gap={5} align="center" padding={{ top: 3, bottom: 2 }}>
        <Icon name="payment-confirmed" size={80} color="accent" />
        <Text typography="receiptTitle" align="center">
          Payment received
        </Text>
        <PaymentAmount symbol={amount.startsWith('$') ? '$' : undefined} amount={amount.replace(/^\$/, '')} equivalent={equivalent} />
        <PrivacyLabel bitcoin={bitcoin} />
      </VStack>
      <VStack gap={2}>
        <TillAction label="Next customer" onPress={onNextCustomer} />
        <Pressable
          label="Share receipt"
          onPress={onShare}
          height={36}
          gap={2}
          align="center"
          justify="center"
        >
          <Icon name="share" size={14} color="textMuted" />
          <Text typography="description" color="textMuted">
            Share receipt
          </Text>
        </Pressable>
      </VStack>
    </VStack>
  );
}
