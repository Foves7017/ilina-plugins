import { Typography } from '@mui/material'

type PhoneProjectCardBottomProp = {
  count: number
}

export function PhoneProjectCardBottom({ count }: PhoneProjectCardBottomProp) {
  return (
    <Typography 
      align="right"
      component='p'
      variant='overline'
      sx={{
        mx: 1.5,
        mt: 0.5,
        color: 'info.main',
      }}
    >
      共 {count} 个事件
    </Typography>
  )
}
