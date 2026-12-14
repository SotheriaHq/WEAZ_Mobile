import type {
  ConversationLastMessage,
  ConversationSummary,
  MessageDeliveredRealtimeEvent,
  MessageReadRealtimeEvent,
} from '@/src/types/messaging';

type OutgoingStatus = NonNullable<ConversationLastMessage['deliveryStatus']>;

const STATUS_RANK: Record<OutgoingStatus, number> = {
  SENT: 0,
  DELIVERED: 1,
  READ: 2,
};

export function conversationReceiptState(item: ConversationSummary): OutgoingStatus | null {
  const last = item.lastMessage;
  if (!last || !last.isMine) return null;
  return last.deliveryStatus;
}

function upgrade(
  list: ConversationSummary[],
  matches: (item: ConversationSummary) => boolean,
  next: OutgoingStatus,
): ConversationSummary[] {
  let changed = false;
  const result = list.map((item) => {
    const last = item.lastMessage;
    if (!last || !last.isMine || !last.deliveryStatus || !matches(item)) return item;
    if (STATUS_RANK[last.deliveryStatus] >= STATUS_RANK[next]) return item;
    changed = true;
    return { ...item, lastMessage: { ...last, deliveryStatus: next } };
  });
  return changed ? result : list;
}

export function applyConversationDelivered(
  list: ConversationSummary[],
  payload: MessageDeliveredRealtimeEvent,
): ConversationSummary[] {
  const ids = new Set(
    (Array.isArray(payload.messageIds) ? payload.messageIds : []).filter(
      (id): id is string => typeof id === 'string' && id.length > 0,
    ),
  );
  if (ids.size === 0) return list;
  return upgrade(
    list,
    (item) => Boolean(item.lastMessage && ids.has(item.lastMessage.id)),
    'DELIVERED',
  );
}

export function applyConversationRead(
  list: ConversationSummary[],
  payload: MessageReadRealtimeEvent,
  currentUserId: string | null,
): ConversationSummary[] {
  const readMessageId = typeof payload.lastReadMessageId === 'string' ? payload.lastReadMessageId : null;
  const readBy = typeof payload.readByUserId === 'string' ? payload.readByUserId : null;
  if (!currentUserId || !readMessageId || !readBy || readBy === currentUserId) return list;
  return upgrade(
    list,
    (item) => item.lastMessage?.id === readMessageId,
    'READ',
  );
}
