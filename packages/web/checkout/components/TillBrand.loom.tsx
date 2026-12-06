import { HStack, VStack, Icon, Text } from '@loom/primitives';

export const loom = { id: 'cmp_till_brand', version: '1.0.0' } as const;

export function TillBrand() {
  return (
    <HStack gap={2} align="center">
      <VStack
        width={36}
        height={36}
        align="center"
        justify="center"
        background="accent"
        cornerRadius="sm"
      >
        <Icon name="layers" size={21} color="onAccent" />
      </VStack>
      <Text typography="brand">zkool</Text>
      <Text typography="brandSuffix" color="accent">
        till
      </Text>
    </HStack>
  );
}
