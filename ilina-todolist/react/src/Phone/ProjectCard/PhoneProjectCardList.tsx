import { 
    List,
} from "@mui/material"

import { PhoneProjectCardListItem } from './PhoneProjectCardListItem';

import type { EventData } from "@/ApiModel";

type PhoneProjectCardListProps = {
  events: EventData[]
  /** 完成态切换请求进行中（透传给每一行的复选框） */
  togglePending?: boolean
  /** 点整行：打开事件详情 */
  onOpenEvent: (event: EventData) => void
  /** 切换完成态（复选框 / 菜单） */
  onToggleFinish: (event: EventData) => void
  /** 菜单「删除」：交给 PhoneProjectCard 二次确认 */
  onDeleteEvent: (event: EventData) => void
}

export function PhoneProjectCardList({
  events,
  togglePending = false,
  onOpenEvent,
  onToggleFinish,
  onDeleteEvent,
}: PhoneProjectCardListProps) {
  return (
    <List sx={{ padding: 0, margin: 0}}>
      { events.map(event => <PhoneProjectCardListItem 
                                key={event.uuid}
                                event={event}
                                togglePending={togglePending}
                                onOpen={() => onOpenEvent(event)}
                                onToggleFinish={() => onToggleFinish(event)}
                                onDelete={() => onDeleteEvent(event)}
                              />) }
    </List>
  )
}
