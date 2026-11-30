import { 
    Card,
    TextField,
    CardContent,
    Stack,
    Divider,
    Slider,
    Typography,
    Button,
    Dialog,
    DialogContent,
    DialogActions,
    Switch,
    MenuItem,
} from '@mui/material'
import { DatePicker } from '@mui/x-date-pickers/DatePicker'
import { LocalizationProvider } from '@mui/x-date-pickers/LocalizationProvider'
import { AdapterDateFns } from '@mui/x-date-pickers/AdapterDateFns'
import { zhCN } from 'date-fns/locale'
import { useState } from 'react'

import type { EventData, EventPatchBody, ProjectOption, SubEventData } from './DataModel'

type EventDetialProps = {
    /** 模式：edit = 编辑已有事件（缺省）；add = 新建事件（隐藏子任务区，保存按钮变「添加」） */
    mode?: 'edit' | 'add'
    data: EventData
    /** 提交进行中：禁用保存/添加按钮防重复提交 */
    isPending?: boolean
    onCancel: () => void
    /** 保存：把与 data 有差异的字段（patch，可能为空）交给父组件；
     *  targetProject 仅当「所属项目」被改动时给出（'' = 移到独立事件区），未改动时是 undefined */
    onSubmit: (patch: EventPatchBody, targetProject?: string) => void
    /** 以下为编辑模式专用 */
    /** 项目候选（传了才渲染「所属项目」下拉） */
    projects?: ProjectOption[]
    /** 事件当前所属项目 uuid（'' = 独立事件区，与 projects 成对使用） */
    projectUUID?: string
    /** 删除事件（传了才渲染「删除事件」按钮，二次确认在组件内） */
    onDelete?: () => void
    onAddSub?: (name?: string) => void
    onToggleSub?: (sub: SubEventData) => void
    onUpdateSub?: (subUuid: string, name: string) => void
    onDeleteSub?: (subUuid: string) => void
}

export function EventDetial({ mode='edit', data, isPending=false, onCancel, onSubmit, projects, projectUUID, onDelete, onAddSub, onToggleSub, onUpdateSub, onDeleteSub }: EventDetialProps) {
    // 受控状态：以传入的 data 初始化
    // （父组件渲染时用 key={event.uuid}，切换事件时整个组件重新挂载、状态重置）
    const [name, setName] = useState(data.name)
    const [description, setDescription] = useState(data.description)
    const [importance, setImportance] = useState(data.importance)
    const [urgency, setUrgency] = useState(data.urgency)
    // 截止日期：开关关闭 = 无截止日期（保存时清空）；打开 = 用 DatePicker 选日期
    const [hasDeadline, setHasDeadline] = useState(data.deadline !== null)
    const [deadlineDate, setDeadlineDate] = useState<Date | null>(
        data.deadline !== null ? new Date(data.deadline * 1000) : new Date()
    )
    // 预计完成时间：与截止日期同一模式（开关关闭 = 清空；打开 = DatePicker 选日期）
    const [hasPredTime, setHasPredTime] = useState(data.pred_time !== null)
    const [predTimeDate, setPredTimeDate] = useState<Date | null>(
        data.pred_time !== null ? new Date(data.pred_time * 1000) : new Date()
    )

    // “添加/编辑子任务”弹窗：editingSub 为 null = 创建模式，非 null = 编辑模式（多一个删除按钮）
    const [subDialogOpen, setSubDialogOpen] = useState(false)
    const [editingSub, setEditingSub] = useState<SubEventData | null>(null)
    const [subName, setSubName] = useState('')
    // 所属项目：初值 = 事件当前归属（'' = 独立事件区）；与 projectUUID 不同则保存时走 POST /events/move
    const [targetProject, setTargetProject] = useState(projectUUID ?? '')
    // 删除事件二次确认弹窗
    const [confirmDelete, setConfirmDelete] = useState(false)

    // diff：只提交有变化的字段（后端语义：未传 = 不改）
    const patch: EventPatchBody = {}
    if (name !== data.name) patch.name = name
    if (description !== data.description) patch.description = description
    if (importance !== data.importance) patch.importance = importance
    if (urgency !== data.urgency) patch.urgency = urgency
    // deadline diff：开关关且原本有日期 → 清空（后端语义 <=0 清空）；开关开且日期有变化 → 写入（UNIX 秒）
    if (!hasDeadline) {
        if (data.deadline !== null) patch.deadline = -1
    } else if (deadlineDate !== null) {
        const seconds = Math.floor(deadlineDate.getTime() / 1000)
        if (seconds !== data.deadline) patch.deadline = seconds
    }
    // pred_time diff：同 deadline
    if (!hasPredTime) {
        if (data.pred_time !== null) patch.pred_time = -1
    } else if (predTimeDate !== null) {
        const seconds = Math.floor(predTimeDate.getTime() / 1000)
        if (seconds !== data.pred_time) patch.pred_time = seconds
    }
    // 去向改动：仅编辑模式（未传 projectUUID 时永远算没改）——不动 patch，单独作为 onSubmit 的第二参
    const projectChanged = projectUUID !== undefined && targetProject !== projectUUID

    const closeSubDialog = () => {
        setSubDialogOpen(false)
        setEditingSub(null)
        setSubName('')
    }
    const openCreateSub = () => {
        setEditingSub(null)
        setSubName('')
        setSubDialogOpen(true)
    }
    const openEditSub = (sub: SubEventData) => {
        setEditingSub(sub)
        setSubName(sub.name)
        setSubDialogOpen(true)
    }
    // 弹窗确认按钮：创建模式走添加；编辑模式在名字有变化时改名
    const submitSub = () => {
        const trimmed = subName.trim()
        if (editingSub === null) {
            onAddSub?.(trimmed === '' ? undefined : trimmed)
        } else if (trimmed !== '' && trimmed !== editingSub.name) {
            onUpdateSub?.(editingSub.uuid, trimmed)
        }
        closeSubDialog()
    }
    const removeSub = () => {
        if (editingSub !== null) onDeleteSub?.(editingSub.uuid)
        closeSubDialog()
    }

    return (
        <>
            <Card>
                <CardContent>
                    <Stack spacing={2}>
                        {/* 事件名称 */}
                        <TextField variant='standard' label='' value={name} onChange={(e) => setName(e.target.value)}/>  
                        {/* 事件描述 */}
                        <TextField label='' multiline value={description} onChange={(e) => setDescription(e.target.value)}/>
                        {/* 所属项目（仅编辑模式：新建事件的去向由所在卡片决定） */}
                        {mode === 'edit' && projects && <TextField
                            select
                            label='所属项目'
                            value={targetProject}
                            onChange={(e) => setTargetProject(e.target.value)}
                            disabled={isPending}
                            helperText={projectChanged ? '保存后移动' : undefined}
                        >
                            <MenuItem value=''>未分组事件</MenuItem>
                            {projects.map((p) => <MenuItem key={p.uuid} value={p.uuid}>{p.name}</MenuItem>)}
                        </TextField>}
                        <Divider />
                        {/* 重要性和紧急性 */}
                        <Stack direction={'row'} spacing={2} sx={{alignItems: 'center'}}>
                            <Typography>重要性</Typography>
                            <Slider min={-1} max={1} step={0.01} aria-label='重要性' sx={{ flex: 1, maxWidth: 240 }} valueLabelDisplay='auto' value={importance} onChange={(_, v) => setImportance(v as number)}/>
                        </Stack>
                        <Stack direction={'row'} spacing={2} sx={{alignItems: 'center'}}>
                            <Typography>紧急性</Typography>
                            <Slider min={-1} max={1} step={0.01} aria-label='紧急性' sx={{ flex: 1, maxWidth: 240 }} valueLabelDisplay='auto' value={urgency} onChange={(_, v) => setUrgency(v as number)}/>
                        </Stack>
                        {/* 截止日期：开关关闭 = 清空；打开 = 下方 DatePicker 选择 */}
                        <Stack direction={'row'} spacing={2} sx={{ alignItems: 'center' }}>
                            <Typography>截止日期</Typography>
                            <Switch checked={hasDeadline} onChange={(e) => setHasDeadline(e.target.checked)}/>
                        </Stack>
                        {hasDeadline && <LocalizationProvider dateAdapter={AdapterDateFns} adapterLocale={zhCN}>
                            <DatePicker
                                label='截止日期'
                                value={deadlineDate}
                                onChange={(v) => setDeadlineDate(v)}
                                format='yyyy-MM-dd'
                            />
                        </LocalizationProvider>}
                        {/* 预计完成时间：同截止日期模式 */}
                        <Stack direction={'row'} spacing={2} sx={{ alignItems: 'center' }}>
                            <Typography>预计完成</Typography>
                            <Switch checked={hasPredTime} onChange={(e) => setHasPredTime(e.target.checked)}/>
                        </Stack>
                        {hasPredTime && <LocalizationProvider dateAdapter={AdapterDateFns} adapterLocale={zhCN}>
                            <DatePicker
                                label='预计完成日期'
                                value={predTimeDate}
                                onChange={(v) => setPredTimeDate(v)}
                                format='yyyy-MM-dd'
                            />
                        </LocalizationProvider>}
                        <Divider />
                        {/* 子任务（仅编辑模式；新建事件还没有 uuid）：左键切换完成，右键打开编辑（拦截浏览器默认菜单） */}
                        {mode === 'edit' && <Stack spacing={1}>
                            {data.subevents && data.subevents.map((subEvent) => (
                                <Button
                                    variant='outlined'
                                    key={subEvent.uuid}
                                    sx={subEvent.is_finished ? { textDecoration: 'line-through' } : undefined}
                                    onClick={() => onToggleSub?.(subEvent)}
                                    onContextMenu={(e) => { e.preventDefault(); openEditSub(subEvent) }}
                                >{subEvent.name}</Button>
                            ))}
                            <Button variant='outlined' sx={{ borderStyle: 'dashed' }} disabled={isPending} onClick={openCreateSub}>+ 添加子任务</Button>
                        </Stack>}
                        {/* 保存（字段改动由父组件走 PATCH；去向改动走 POST /events/move；两样都没有时父组件直接关弹窗） */}
                        <Stack direction={'row'} sx={{ justifyContent: 'end', alignItems: 'center' }} spacing={2}>
                            {mode === 'edit' && onDelete && <Button color='error' sx={{ mr: 'auto' }} disabled={isPending} onClick={() => setConfirmDelete(true)}>删除事件</Button>}
                            <Button onClick={onCancel}>取消</Button>
                            <Button disabled={isPending} onClick={() => onSubmit(patch, projectChanged ? targetProject : undefined)}>{mode === 'add' ? '添加' : '保存'}</Button>
                        </Stack>
                    </Stack>
                </CardContent>
            </Card>
            {/* 添加/编辑子任务弹窗 */}
            <Dialog open={subDialogOpen} onClose={closeSubDialog} fullWidth maxWidth='xs'>
                <DialogContent>
                    <TextField
                        autoFocus
                        fullWidth
                        label={editingSub ? '编辑子任务' : '子任务名称'}
                        placeholder={editingSub ? undefined : '留空则自动生成'}
                        value={subName}
                        onChange={(e) => setSubName(e.target.value)}
                        onKeyDown={(e) => { if (e.key === 'Enter') submitSub() }}
                    />
                </DialogContent>
                <DialogActions>
                    {editingSub && <Button color='error' sx={{ mr: 'auto' }} disabled={isPending} onClick={removeSub}>删除</Button>}
                    <Button onClick={closeSubDialog}>取消</Button>
                    <Button disabled={isPending} onClick={submitSub}>{editingSub ? '保存' : '添加'}</Button>
                </DialogActions>
            </Dialog>
            {/* 删除事件确认（不可逆：子任务一并删除） */}
            <Dialog open={confirmDelete} onClose={() => setConfirmDelete(false)} fullWidth maxWidth='xs'>
                <DialogContent>
                    <Typography>确认删除这个事件？它的子任务会一并删除，且无法恢复。</Typography>
                </DialogContent>
                <DialogActions>
                    <Button onClick={() => setConfirmDelete(false)}>取消</Button>
                    <Button color='error' disabled={isPending} onClick={() => { setConfirmDelete(false); onDelete?.() }}>删除</Button>
                </DialogActions>
            </Dialog>
        </>
    )
}
