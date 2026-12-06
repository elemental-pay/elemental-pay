import { Pressable, Text, Icon } from '@loom/primitives';

export interface TillActionProps {
  label: string;
  primary?: boolean;
  leadingIcon?: 'qr' | 'link' | 'share';
  showArrow?: boolean;
  disabled?: boolean;
  onPress?: () => void;
}

export const loom = { id: 'cmp_till_action', version: '1.1.0' } as const;

export function TillAction({
  label,
  primary = true,
  leadingIcon,
  showArrow = false,
  disabled = false,
  onPress,
}: TillActionProps) {
  return (
    <Pressable
      label={label}
      onPress={onPress}
      disabled={disabled}
      width="fill"
      height={52}
      padding={4}
      gap={2}
      align="center"
      justify={showArrow ? 'spaceBetween' : 'center'}
      background={primary ? 'accent' : 'surfaceRaised'}
      cornerRadius="input"
    >
      {leadingIcon && (
        <Icon name={leadingIcon} size={18} color={primary ? 'onAccent' : 'textPrimary'} />
      )}
      <Text typography="action" color={primary ? 'onAccent' : 'textPrimary'}>
        {label}
      </Text>
      {showArrow && (
        <Icon name="arrow-up-right" size={18} color={primary ? 'onAccent' : 'textPrimary'} />
      )}
    </Pressable>
  );
}
