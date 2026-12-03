import { 
    List,
    Card,
    Stack,
    Button,
    Dialog,
    Divider,
    Collapse,
    TextField,
    IconButton,
    Typography,
    CardContent,
    ListItemText,
    ListItemButton,
    DialogContent,
    ListItemIcon,
    ListItem,
    DialogActions,
} from "@mui/material";

import * as React from 'react'
import { format } from 'date-fns'

import type { EventData, SubEventData } from "@/ApiModel";

import AddIcon from '@mui/icons-material/Add';
import ExpandLess from '@mui/icons-material/ExpandLess';
import CheckBoxIcon from '@mui/icons-material/CheckBox';
import DeleteIcon from '@mui/icons-material/Delete';
import ExpandMore from '@mui/icons-material/ExpandMore';
import EditSquareIcon from '@mui/icons-material/EditSquare';
import CheckBoxOutlineBlankIcon from '@mui/icons-material/CheckBoxOutlineBlank';

type PcProjectCardItemProps = {
    eventData: EventData
    shotBy: string
    /** 任一 mutation 进行中：禁用勾选/编辑/子任务按钮，防重复提交 */
    isPending?: boolean
    /** 勾选/取消完成（PATCH /events/event/{uuid} body: is_finished） */
    onToggleFinished: () => void
    /** 打开事件详情弹窗（编辑字段 / 移到别的项目 / 删除事件） */
    onEdit: () => void
    /** 添加子任务（name 为 undefined = 后端自动生成默认名） */
    onAddSub: (name?: string) => void
    /** 子任务勾选完成（PATCH .../sub/{sub_uuid}） */
    onToggleSub: (sub: SubEventData) => void
    /** 删除子任务（DELETE .../sub/{sub_uuid}） */
    onDeleteSub: (subUuid: string) => void
}

/** 重要性 / 紧急性：把 ±1.0 这种分值排整齐（0 → +0.0、-1 → -1.0） */
function formatScore(value: number) {
    let num_s = value.toString()
    if (value == 1 || value == -1 || value == 0) num_s += '.0'
    if (value >= 0) num_s = '+' + num_s
    return num_s
}

/** 秒级 UNIX 时间戳 → 「YYYY年MM月DD日HH时MM分SS秒」 */
function formatTime(seconds: number) {
    return format(new Date(seconds * 1000), 'yyyy年MM月dd日HH时mm分ss秒')
}

export function PcProjectCardItem({
    eventData,
    shotBy,
    isPending = false,
    onToggleFinished,
    onEdit,
    onAddSub,
    onToggleSub,
    onDeleteSub,
}: PcProjectCardItemProps) {
    let desc
    if (eventData.description.length > 100) {
        desc = eventData.description.substring(0, 100) + '...'
    } else {
        desc = eventData.description
    }

    const [subeventOpen, setSubeventOpen] = React.useState(false)
    const handleOpenSubevent = () => {
        setSubeventOpen(!subeventOpen)
    }

    // 「添加子任务」弹窗：留空则让后端自动命名（与 EventDetial 的子任务弹窗行为一致）
    const [addSubOpen, setAddSubOpen] = React.useState(false)
    const [subName, setSubName] = React.useState('')
    const openAddSub = () => {
        setSubName('')
        setAddSubOpen(true)
    }
    const closeAddSub = () => {
        setAddSubOpen(false)
        setSubName('')
    }
    const submitAddSub = () => {
        const trimmed = subName.trim()
        onAddSub(trimmed === '' ? undefined : trimmed)
        closeAddSub()
    }

    let shotInfo 
    switch (shotBy) {
        case 'CreateTime':
            shotInfo = <Typography variant='caption' color="info" sx={{p: 0, m: 0}}>创建时间: {formatTime(eventData.create_time)}</Typography>
            break
        case 'Importance':
            shotInfo = <Typography variant='caption' color="info" sx={{p: 0, m: 0}}>重要性: {formatScore(eventData.importance)}</Typography>
            break
        case 'Urgency':
            shotInfo = <Typography variant='caption' color="info" sx={{p: 0, m: 0}}>紧急性: {formatScore(eventData.urgency)}</Typography>
            break
        default:
            shotInfo = <></>
    }

    return (
        <>
            <Card variant='outlined'>
                <CardContent>
                    <Stack spacing={1.5} divider={<Divider sx={{p: 0, m: 0}}/>}>
                        <Stack direction="row" sx={{alignItems: "center"}}>
                            <IconButton
                                aria-label={eventData.is_finished ? '标记为未完成' : '标记为已完成'}
                                disabled={isPending}
                                onClick={onToggleFinished}
                                sx={{mr: 1}}
                            >
                                {eventData.is_finished ? <CheckBoxIcon /> : <CheckBoxOutlineBlankIcon />}
                            </IconButton>
                            <Typography
                                variant="h6"
                                sx={{
                                    flex: 1,
                                    // 完成态：标题划线 + 次级色（参考旧版 EventListCard 的 row-finished 处理）
                                    ...(eventData.is_finished && { textDecoration: 'line-through', color: 'text.secondary' }),
                                }}
                            >{eventData.name}</Typography>
                            {shotInfo}
                            <IconButton aria-label='编辑事件' disabled={isPending} onClick={onEdit}>
                                <EditSquareIcon fontSize="small"/>
                            </IconButton>
                        </Stack>

                        { eventData.description.length > 0 && (
                            <Typography
                                variant="body1"
                                sx={{
                                    px: 1,
                                    ...(eventData.is_finished && { color: 'text.secondary' }),
                                }}
                            >{desc}</Typography>
                        )}

                        { eventData.subevents.length > 0 && (
                            <List 
                                sx={{p: 0, m: 0}}
                                dense={true}
                            >
                                <ListItemButton onClick={handleOpenSubevent} sx={{ pl: 1, p: 0, pr: 2.6}}>
                                    <ListItemText>{"子任务 (" + eventData.subevents.filter(e => e.is_finished).length + '/' + eventData.subevents.length + ')'}</ListItemText>
                                    {subeventOpen ? <ExpandLess /> : <ExpandMore />}
                                </ListItemButton>

                                <Collapse in={subeventOpen}>
                                    {eventData.subevents.map(subeventData => (
                                        <ListItem key={subeventData.uuid} sx={{ pl: 4, py: 0}}>
                                            <ListItemButton
                                                sx={{ p: 0}}
                                                disabled={isPending}
                                                onClick={() => onToggleSub(subeventData)}
                                            >
                                                <ListItemText>{subeventData.is_finished ? (<s><em>{subeventData.name}</em></s>) : subeventData.name}</ListItemText>
                                            </ListItemButton>
                                            <IconButton
                                                aria-label='删除子任务'
                                                disabled={isPending}
                                                onClick={() => onDeleteSub(subeventData.uuid)}
                                            ><DeleteIcon fontSize="small" sx={{ color: 'error.main' }}/></IconButton>
                                        </ListItem>
                                    ))}
                                    <ListItemButton sx={{pl: 4, py: 0}} disabled={isPending} onClick={openAddSub}>
                                        <ListItemIcon sx={{px: 0, mx: 0, color: 'info.main'}}><AddIcon fontSize="small"/></ListItemIcon>
                                        <ListItemText sx={{color: 'info.main'}}><em>添加子任务</em></ListItemText>
                                    </ListItemButton>
                                </Collapse>
                            </List>
                        )}
                    </Stack>
                </CardContent>
            </Card>
            {/* 添加子任务弹窗（同名子任务由后端按 uuid 区分，没有重名校验） */}
            <Dialog open={addSubOpen} onClose={closeAddSub} fullWidth maxWidth='xs'>
                <DialogContent>
                    <TextField
                        autoFocus
                        fullWidth
                        label='子任务名称'
                        placeholder='留空则自动生成'
                        value={subName}
                        onChange={(e) => setSubName(e.target.value)}
                        onKeyDown={(e) => { if (e.key === 'Enter') submitAddSub() }}
                    />
                </DialogContent>
                <DialogActions>
                    <Button onClick={closeAddSub}>取消</Button>
                    <Button disabled={isPending} onClick={submitAddSub}>添加</Button>
                </DialogActions>
            </Dialog>
        </>
    )
}
