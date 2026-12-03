import { Typography } from '@mui/material'

type PcProjectCardBottomProp = {
  count: number
}

export function PcProjectCardBottom({ count }: PcProjectCardBottomProp) {
  return (
    <Typography 
      align="right"
      component='p'
      variant='caption'
      sx={{
        color: 'info.main',
        px: 3,
        pb: 3,
      }}
    >
      共 {count} 个事件
    </Typography>
  )
}
