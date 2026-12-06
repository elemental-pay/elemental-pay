import type { ReactNode } from 'react';
import { HStack, VStack, Text, Icon, Pressable } from '@loom/primitives';
import type { AxisSize, SpacingKey } from '@loom/primitives';

export function Eyebrow({ children }: { children: string }) {
  return (
    <Text typography="eyebrow" color="textMuted">
      {children.toUpperCase()}
    </Text>
  );
}

export function Card({
  children,
  width = 'fill',
  gap = 5,
}: {
  children: ReactNode;
  width?: AxisSize;
  gap?: SpacingKey;
}) {
  return (
    <VStack width={width} padding={6} gap={gap} background="card" cornerRadius="card">
      {children}
    </VStack>
  );
}

export function Field({ label, placeholder }: { label: string; placeholder: string }) {
  return (
    <VStack width="fill" gap={2}>
      <Text typography="caption" color="textMuted">
        {label}
      </Text>
      <VStack width="fill" padding={4} background="inputSurface" cornerRadius="input">
        <Text typography="description" color="textMuted">
          {placeholder}
        </Text>
      </VStack>
    </VStack>
  );
}

export function CloseButton({ onPress }: { onPress?: () => void }) {
  return (
    <Pressable
      label="Close"
      onPress={onPress}
      width={36}
      height={36}
      align="center"
      justify="center"
      background="surfaceRaised"
      cornerRadius="full"
    >
      <Icon name="close" size={13} color="textMuted" />
    </Pressable>
  );
}

export function NewPaymentHeading({ wide = false }: { wide?: boolean }) {
  return (
    <VStack gap={2}>
      <Eyebrow>Point of sale</Eyebrow>
      <Text typography={wide ? 'desktopTitle' : 'screenTitle'}>New payment</Text>
      <Text typography="description" color="textMuted">
        Enter an amount to create a payment request.
      </Text>
    </VStack>
  );
}

export function PrivacyLabel({ bitcoin = false }: { bitcoin?: boolean }) {
  const color = bitcoin ? 'bitcoin' : 'accent';
  return (
    <HStack gap={2} align="center" justify="center">
      <Icon name={bitcoin ? 'eye' : 'shield'} size={12} color={color} />
      <Text typography="small" color={color}>
        {bitcoin ? 'Public on-chain' : 'Shielded'}
      </Text>
    </HStack>
  );
}
