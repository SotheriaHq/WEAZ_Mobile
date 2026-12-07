import React from 'react';
import { View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { AppText } from '@/components/ui/AppText';

export type ReceiptState = 'SENDING' | 'SENT' | 'DELIVERED' | 'READ' | 'FAILED';

const CHECK = 'M9.2 15.9 4.9 11.6l1.6-1.6 2.7 2.7 8.3-8.3 1.6 1.6z';

const STACK_OFFSET = 6.5;

export function MessageReceiptTicks({
  state,
  size = 15,
  color,
  readColor,
}: {
  state: ReceiptState;
  size?: number;
  color: string;
  readColor: string;
}) {
  if (state === 'SENDING') {
    return (
      <AppText variant="captionRegular" tone="inverse" accessibilityLabel="Sending">
        🕘
      </AppText>
    );
  }

  if (state === 'FAILED') {
    return (
      <AppText variant="captionBold" tone="danger" accessibilityLabel="Not sent">
        !
      </AppText>
    );
  }

  const doubled = state === 'DELIVERED' || state === 'READ';
  const tint = state === 'READ' ? readColor : color;
  const label = state === 'READ' ? 'Read' : doubled ? 'Delivered' : 'Sent';

  const viewBoxHeight = 24 + (doubled ? STACK_OFFSET : 0);

  return (
    <View accessibilityRole="image" accessibilityLabel={label}>
      <Svg
        width={size}
        height={size * (viewBoxHeight / 24)}
        viewBox={`0 0 24 ${viewBoxHeight}`}
      >
        <Path d={CHECK} fill={tint} />
        {doubled ? (
          <Path d={CHECK} fill={tint} transform={`translate(0 ${STACK_OFFSET})`} />
        ) : null}
      </Svg>
    </View>
  );
}

export default MessageReceiptTicks;
