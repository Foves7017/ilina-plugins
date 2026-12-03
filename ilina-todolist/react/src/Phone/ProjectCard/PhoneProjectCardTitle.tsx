import {
    Stack,
    Typography,
    IconButton,
} from '@mui/material'

import AddBoxIcon from '@mui/icons-material/AddBox';
import EditSquareIcon from '@mui/icons-material/EditSquare';

type PhoneProjectCardTitleProps = {
  title: string,
  /** 「编辑项目」：打开改名弹窗（由 PhoneProjectCard 提供）。不传 = 不渲染该图标（未分组事件区不是真项目） */
  onEditProject?: () => void,
  /** 「添加事件」：打开 EventDetial 的 add 模式弹窗 */
  onAddEvent: () => void,
}

export function PhoneProjectCardTitle({ title, onEditProject, onAddEvent }: PhoneProjectCardTitleProps) {
  return (
    <Stack 
      direction="row" 
      sx={{
        alignItems: 'center',
        justifyContent: 'space-between',
        m: 1,
        mb: 0,
        ml: 1.5,
      }}
    >
      {/* 项目名可能很长：noWrap + minWidth 0 让它自己缩成省略号，不把两个图标挤出屏幕 */}
      <Typography variant='h5' noWrap sx={{ minWidth: 0 }}>{title}</Typography>
      <Stack direction='row' sx={{ alignItems: 'center', flexShrink: 0 }}>
        {onEditProject && <IconButton aria-label='编辑项目' onClick={onEditProject}>
          <EditSquareIcon />
        </IconButton>}
        <IconButton aria-label='添加事件' onClick={onAddEvent}>
          <AddBoxIcon />
        </IconButton>
      </Stack>
    </Stack>
  )
}
