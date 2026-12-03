import { useState } from 'react'

import {
    ListItem,
    ListItemIcon,
    ListItemText,
    ListItemButton,
    IconButton,
    Menu,
    MenuItem,
} from '@mui/material'

import MenuIcon from '@mui/icons-material/Menu';
import CheckBoxIcon from '@mui/icons-material/CheckBox';
import CheckBoxOutlineBlankIcon from '@mui/icons-material/CheckBoxOutlineBlank';

import type { EventData } from '@/ApiModel'

type PhoneProjectCardListItemProps = {
  /** 整个事件对象：完成态、描述截断都从它取 */
  event: EventData,
  /** 完成态切换请求进行中（禁用左侧复选框，防连点） */
  togglePending?: boolean,
  /** 点整行 → 打开 EventDetial 编辑（移动 / 删除 / 子任务都在弹窗里） */
  onOpen: () => void,
  /** 点复选框 或 菜单「标记完成/取消完成」→ 切换完成态 */
  onToggleFinish: () => void,
  /** 菜单「删除」→ 交给父组件二次确认 */
  onDelete: () => void,
}

export function PhoneProjectCardListItem({
  event,
  togglePending = false,
  onOpen,
  onToggleFinish,
  onDelete,
}: PhoneProjectCardListItemProps) {
  // 右侧「…」菜单：锚点 = 被点的那个 IconButton（每行各管各的，不上升成父状态）
  const [menuAnchor, setMenuAnchor] = useState<HTMLElement | null>(null)
  const closeMenu = () => setMenuAnchor(null)

  const { name, description, is_finished: isFinished } = event
  // 手机端描述只保留一行预览（与原来的 10 字截断保持一致，避免长描述把行撑高）
  const desc = description ?? ''
  const subtitle = desc.length > 10 ? desc.substring(0, 10) + '...' : desc

  return (
    <ListItem
      disablePadding
      // 菜单固定在右侧：不参与 ListItemButton 的点击区域
      secondaryAction={
        <IconButton
          edge='end'
          aria-label='事件操作'
          onClick={(e) => setMenuAnchor(e.currentTarget)}
        >
          <MenuIcon />
        </IconButton>
      }
    >
      {/* 整行点击 → 打开详情（pr 留出 secondaryAction 的位置，否则文字会钻到图标下面） */}
      <ListItemButton onClick={onOpen} sx={{ py: 1, pr: 8 }}>
        <ListItemIcon sx={{ minWidth: 40 }}>
          {/* 复选框是行内的独立交互：必须 stopPropagation，否则会顺带打开弹窗 */}
          <IconButton
            size='small'
            aria-label={isFinished ? '取消完成' : '标记完成'}
            disabled={togglePending}
            onClick={(e) => { e.stopPropagation(); onToggleFinish() }}
          >
            {isFinished ? <CheckBoxIcon color='success' /> : <CheckBoxOutlineBlankIcon />}
          </IconButton>
        </ListItemIcon>
        <ListItemText
          sx={{ minWidth: 0 }}
          primary={name}
          secondary={subtitle}
          slotProps={{
            // 已完成：标题划线 + 次级色，描述一起变灰
            primary: {
              noWrap: true,
              sx: isFinished
                ? { textDecoration: 'line-through', color: 'text.secondary' }
                : undefined,
            },
            secondary: {
              noWrap: true,
              sx: isFinished ? { color: 'text.disabled' } : undefined,
            },
          }}
        />
      </ListItemButton>
      <Menu anchorEl={menuAnchor} open={menuAnchor !== null} onClose={closeMenu}>
        <MenuItem onClick={() => { closeMenu(); onToggleFinish() }}>
          {isFinished ? '取消完成' : '标记完成'}
        </MenuItem>
        <MenuItem onClick={() => { closeMenu(); onOpen() }}>编辑</MenuItem>
        <MenuItem onClick={() => { closeMenu(); onDelete() }} sx={{ color: 'error.main' }}>删除</MenuItem>
      </Menu>
    </ListItem>
  )
}
