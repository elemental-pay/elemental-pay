import { VStack, HStack, Text, Icon, Pressable } from '@loom/primitives';

export interface PrivacyBadgeProps { bitcoin?: boolean; onHelp?: () => void; }
export const loom = { id: 'cmp_privacy_badge', version: '1.1.0' } as const;

export function PrivacyBadge({ bitcoin = false, onHelp }: PrivacyBadgeProps) {
  return <VStack gap={2} width="fill" align="center">
    {bitcoin ? <HStack gap={2} align="center">
      <Icon name="eye" size={14} color="bitcoin"/>
      <Text typography="caption" color="bitcoin">Public on-chain</Text>
    </HStack> : <Pressable label="About shielded transfers" onPress={onHelp} height={44} gap={1} align="center" justify="center">
      <Icon name="shield-check" size={14} color="accent"/>
      <Text typography="caption" color="accent">Shielded</Text>
      <Icon name="circle-help" size={12} color="textMuted"/>
    </Pressable>}
    {bitcoin && <Text typography="caption" color="textMuted" align="center">Addresses and amounts are visible on Bitcoin’s public ledger.</Text>}
  </VStack>;
}
