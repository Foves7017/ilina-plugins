import {
    Stack,
    Select,
    MenuItem,
    InputLabel,
    Typography,
    IconButton,
    FormControl,
    type SelectChangeEvent,
  } from '@mui/material'

import AddBoxIcon from '@mui/icons-material/AddBox';
import EditSquareIcon from '@mui/icons-material/EditSquare';

type PcProjectCardTitleProps = {
  title: string,
  shot: string,
  shotChangeHandler: (event: SelectChangeEvent) => void,
  /** 「编辑项目」图标：打开项目改名弹窗。不传 = 不渲染该图标（未分组事件区不是真项目） */
  onEditProject?: () => void,
  /** 「添加事件」图标：打开事件新建弹窗 */
  onAddEvent: () => void,
}

export function PcProjectCardTitle({ title, shot, shotChangeHandler, onEditProject, onAddEvent }: PcProjectCardTitleProps) {
  return (
    <Stack 
      direction="row" 
      spacing={4}
      sx={{
        alignItems: 'center',
        justifyContent: 'space-between',
        m: 2,
        mb: 0,
        ml: 3,
      }}
    >
      <Typography variant='h5'>{title}</Typography>
      <Stack direction='row' sx={{ alignItems: 'center'}} spacing={1}>

        <FormControl sx={{minWidth: 200, pr: 2}} size='small'>
          <InputLabel id='shot-by-label'>排序方式</InputLabel>
          <Select 
            labelId='shot-by-label' 
            id='shot-by-select'
            value={shot}
            label="排序方式"
            onChange={shotChangeHandler}
            autoWidth
          >
            <MenuItem value={''}>默认</MenuItem>
            <MenuItem value={'CreateTime'}>创建时间</MenuItem>
            <MenuItem value={'Importance'}>重要性</MenuItem>
            <MenuItem value={'Urgency'}>紧急性</MenuItem>
          </Select>
        </FormControl>
        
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
