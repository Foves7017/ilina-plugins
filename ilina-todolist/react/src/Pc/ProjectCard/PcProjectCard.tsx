import {
    Card,
    Stack,
    Button,
    Dialog,
    TextField,
    Typography,
    CardContent,
    DialogContent,
    DialogActions,
    type SelectChangeEvent
} from '@mui/material'

import * as React from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'

import type { EventData, EventPatchBody, ProjectData, SubEventData } from "@/ApiModel"
import { EventDetial } from "@/EventDetial"

import { PcProjectCardItem } from './PcProjectCardItem'
import { PcProjectCardTitle } from "./PcProjectCardTitle"
import { PcProjectCardBottom } from './PcProjectCardBottom'

// 项目候选（事件详情「所属项目」下拉用）：ApiModel 里没有对应类型，
// 这里就地声明，与旧版 DataModel 的 ProjectOption 结构一致（uuid + name）
type ProjectOption = {
    uuid: string
    name: string
}

// 新建事件的空白模板：EventDetial 以 data 初始化受控状态，add 模式喂它
const EMPTY_EVENT: EventData = {
    name: '', uuid: '', is_finished: false, description: '',
    subevents: [], create_time: 0, pred_time: null, deadline: null, importance: 0, urgency: 0,
}

type PcProjectCardProps = {
    data: ProjectData
    /** 卡片根元素的 DOM id（项目列表点击滚动定位用） */
    id?: string
    /** 项目候选（事件详情里「所属项目」下拉用；缺省 = 不显示该下拉，即不能把事件移到别的项目） */
    projects?: ProjectOption[]
    /** false = 这不是一个真项目（未分组事件区）：隐藏「编辑项目」入口，避免对 uuid='' 发改名/删除请求 */
    isProject?: boolean
}

export function PcProjectCard({ data, id, projects, isProject = true }: PcProjectCardProps) {
    // 排序方式：'' = 默认（后端顺序）/ CreateTime / Importance / Urgency
    const [shot, setShot] = React.useState('');

    const shotChangeHandler = (event: SelectChangeEvent) => {
        setShot(event.target.value as string);
    }

    // 详情弹窗：当前正在编辑的事件（null = 关闭）。data.events 刷新后这个快照不会自动更新，
    // 子任务增删改要同步改它（见下面的 patchLocalSub / onAddSub）
    const [detailEvent, setDetailEvent] = React.useState<EventData | null>(null)
    // 添加事件弹窗（复用 EventDetial 的 add 模式）
    const [addDialogOpen, setAddDialogOpen] = React.useState(false)
    // 项目编辑弹窗（改名 + 删除）
    const [projectEditOpen, setProjectEditOpen] = React.useState(false)
    const [editProjectName, setEditProjectName] = React.useState('')
    const [confirmRemove, setConfirmRemove] = React.useState(false)

    const queryClient = useQueryClient()

    // 保存详情：字段改动 → PATCH /events/event/{uuid}；所属项目改动 → POST /events/move（可能同时发生）
    // 两者都成功才关弹窗。targetProject 为 undefined = 没改去向（'' = 移入独立事件区）
    const patchMutation = useMutation({
        mutationFn: async ({ uuid, patch, targetProject }: { uuid: string; patch: EventPatchBody; targetProject?: string }) => {
            if (Object.keys(patch).length > 0) {
                const res = await fetch(`/events/event/${uuid}`, {
                    method: 'PATCH',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(patch),
                })
                if (!res.ok) throw new Error(`保存失败：HTTP ${res.status}`)
            }
            if (targetProject !== undefined) {
                // 移到独立区时省略 target_project_uuid（后端是 UUID|None，传空串会 422）
                const res = await fetch('/events/move', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        event_uuid: uuid,
                        ...(targetProject ? { target_project_uuid: targetProject } : {}),
                    }),
                })
                if (!res.ok) throw new Error(`移动失败：HTTP ${res.status}`)
            }
        },
        onSuccess: () => {
            setDetailEvent(null)
            queryClient.invalidateQueries()
        },
    })

    // 删除事件：DELETE /events/event/{uuid}（子任务一并删除），成功后关弹窗并刷新
    const deleteEventMutation = useMutation({
        mutationFn: async ({ uuid }: { uuid: string }) => {
            const res = await fetch(`/events/event/${uuid}`, { method: 'DELETE' })
            if (!res.ok) throw new Error(`删除事件失败：HTTP ${res.status}`)
            return res.json()
        },
        onSuccess: () => {
            setDetailEvent(null)
            queryClient.invalidateQueries()
        },
    })

    // 勾选完成：切换事件完成状态（toggle 并入 PATCH），成功后失效缓存重新拉取刷新
    const toggleEventMutation = useMutation({
        mutationFn: async ({ uuid, isFinished }: { uuid: string; isFinished: boolean }) => {
            const res = await fetch(`/events/event/${uuid}`, {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ is_finished: isFinished }),
            })
            if (!res.ok) throw new Error(`切换完成状态失败：HTTP ${res.status}`)
            return res.json()
        },
        onSuccess: () => {
            queryClient.invalidateQueries()
        },
    })

    // 添加事件：POST /events/event，去向固定为本卡片所属项目（project_uuid = data.uuid）
    const addEventMutation = useMutation({
        mutationFn: async ({ patch }: { patch: EventPatchBody }) => {
            const res = await fetch('/events/event', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    ...patch,
                    ...(data.uuid ? { project_uuid: data.uuid } : {}),
                }),
            })
            if (!res.ok) throw new Error(`添加失败：HTTP ${res.status}`)
            return res.json()
        },
        onSuccess: () => {
            setAddDialogOpen(false)
            queryClient.invalidateQueries()
        },
    })

    // 项目改名：PATCH /events/project/{uuid}（name 必填）
    const renameProjectMutation = useMutation({
        mutationFn: async ({ uuid, name }: { uuid: string; name: string }) => {
            const res = await fetch(`/events/project/${uuid}`, {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ name }),
            })
            if (!res.ok) throw new Error(`重命名失败：HTTP ${res.status}`)
            return res.json()
        },
        onSuccess: () => {
            setProjectEditOpen(false)
            queryClient.invalidateQueries()
        },
    })

    // 删除项目：DELETE /events/project/{uuid}，项目内所有事件移入独立事件区（不级联删除）
    const removeProjectMutation = useMutation({
        mutationFn: async ({ uuid }: { uuid: string }) => {
            const res = await fetch(`/events/project/${uuid}`, { method: 'DELETE' })
            if (!res.ok) throw new Error(`删除项目失败：HTTP ${res.status}`)
            return res.json()
        },
        onSuccess: () => {
            setProjectEditOpen(false)
            setConfirmRemove(false)
            queryClient.invalidateQueries()
        },
    })

    const openProjectEdit = () => {
        setEditProjectName(data.name)
        setConfirmRemove(false)
        setProjectEditOpen(true)
    }

    const closeProjectEdit = () => {
        setProjectEditOpen(false)
        setConfirmRemove(false)
    }

    const saveProjectName = () => {
        if (editProjectName.trim() === '' || editProjectName === data.name) return
        renameProjectMutation.mutate({ uuid: data.uuid, name: editProjectName.trim() })
    }

    // 添加子任务：POST /events/event/{uuid}/sub（name 为 undefined = 后端自动生成默认名）
    const addSubMutation = useMutation({
        mutationFn: async ({ uuid, name }: { uuid: string; name?: string }): Promise<SubEventData> => {
            const res = await fetch(`/events/event/${uuid}/sub`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                // name 为 undefined 时 JSON 序列化会省略该字段 → 后端自动生成默认名
                body: JSON.stringify({ name }),
            })
            if (!res.ok) throw new Error(`添加子任务失败：HTTP ${res.status}`)
            return res.json()
        },
        onSuccess: (sub) => {
            // detailEvent 是独立快照，缓存刷新不会自动更新它，需手动追加
            setDetailEvent((cur) => cur ? { ...cur, subevents: [...cur.subevents, sub] } : cur)
            queryClient.invalidateQueries()
        },
    })

    // 子任务本地同步辅助：按 uuid 替换 detailEvent 里的对应子任务
    const patchLocalSub = (sub: SubEventData) => {
        setDetailEvent((cur) => cur
            ? { ...cur, subevents: cur.subevents.map((s) => s.uuid === sub.uuid ? sub : s) }
            : cur)
    }

    // 子任务勾选完成：PATCH .../sub/{sub_uuid}（body: is_finished）
    const toggleSubMutation = useMutation({
        mutationFn: async ({ uuid, subUuid, isFinished }: { uuid: string; subUuid: string; isFinished: boolean }): Promise<SubEventData> => {
            const res = await fetch(`/events/event/${uuid}/sub/${subUuid}`, {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ is_finished: isFinished }),
            })
            if (!res.ok) throw new Error(`切换子任务失败：HTTP ${res.status}`)
            return res.json()
        },
        onSuccess: (sub) => {
            patchLocalSub(sub)
            queryClient.invalidateQueries()
        },
    })

    // 子任务改名：同一路由（body: name）
    const updateSubMutation = useMutation({
        mutationFn: async ({ uuid, subUuid, name }: { uuid: string; subUuid: string; name: string }): Promise<SubEventData> => {
            const res = await fetch(`/events/event/${uuid}/sub/${subUuid}`, {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ name }),
            })
            if (!res.ok) throw new Error(`改名失败：HTTP ${res.status}`)
            return res.json()
        },
        onSuccess: (sub) => {
            patchLocalSub(sub)
            queryClient.invalidateQueries()
        },
    })

    // 删除子任务：DELETE .../sub/{sub_uuid}，成功后从详情卡本地移除
    const deleteSubMutation = useMutation({
        mutationFn: async ({ uuid, subUuid }: { uuid: string; subUuid: string }): Promise<SubEventData> => {
            const res = await fetch(`/events/event/${uuid}/sub/${subUuid}`, { method: 'DELETE' })
            if (!res.ok) throw new Error(`删除子任务失败：HTTP ${res.status}`)
            return res.json()
        },
        onSuccess: (_sub, vars) => {
            setDetailEvent((cur) => cur
                ? { ...cur, subevents: cur.subevents.filter((s) => s.uuid !== vars.subUuid) }
                : cur)
            queryClient.invalidateQueries()
        },
    })

    // 所有子任务操作的合计状态（详情卡与事件卡按钮统一防重复提交）
    const subPending = addSubMutation.isPending || toggleSubMutation.isPending
        || updateSubMutation.isPending || deleteSubMutation.isPending
    const subError = addSubMutation.error ?? toggleSubMutation.error
        ?? updateSubMutation.error ?? deleteSubMutation.error

    // 排序：不能原地 sort（data.events 就是 React Query 缓存里那个数组），一律先复制
    let sortedEvent: EventData[]
    switch (shot) {
        case 'CreateTime':
            sortedEvent = [...data.events].sort((a, b) => a.create_time - b.create_time)
            break
        case 'Importance':
            sortedEvent = [...data.events].sort((a, b) => b.importance - a.importance)
            break
        case 'Urgency':
            sortedEvent = [...data.events].sort((a, b) => b.urgency - a.urgency)
            break
        default:
            sortedEvent = data.events
    }

    // 事件卡里的按钮在任一事件/子任务请求在飞时统一禁用
    const itemPending = toggleEventMutation.isPending || subPending

    return (
        <Card id={id} variant='elevation' sx={{ borderRadius: 8 }}>
            <CardContent sx={{ p: 0, '&:last-child': { pb: 0 } }} >
                <PcProjectCardTitle
                    title={data.name}
                    shot={shot}
                    shotChangeHandler={shotChangeHandler}
                    onEditProject={isProject ? openProjectEdit : undefined}
                    onAddEvent={() => setAddDialogOpen(true)}
                />
                <Stack spacing={3} sx={{p: 3}}>
                    {sortedEvent.map(event => <PcProjectCardItem
                        eventData={event}
                        shotBy={shot}
                        key={event.uuid}
                        isPending={itemPending}
                        onToggleFinished={() => toggleEventMutation.mutate({ uuid: event.uuid, isFinished: !event.is_finished })}
                        onEdit={() => setDetailEvent(event)}
                        onAddSub={(name) => addSubMutation.mutate({ uuid: event.uuid, name })}
                        onToggleSub={(sub) => toggleSubMutation.mutate({ uuid: event.uuid, subUuid: sub.uuid, isFinished: !sub.is_finished })}
                        onDeleteSub={(subUuid) => deleteSubMutation.mutate({ uuid: event.uuid, subUuid })}
                    />)}
                </Stack>
                <PcProjectCardBottom count={data.events.length} />
            </CardContent>
            {/* 事件详情弹窗：改写字段走 PATCH，改去向走 POST /events/move，删除走 DELETE */}
            <Dialog open={detailEvent !== null} onClose={() => setDetailEvent(null)} fullWidth maxWidth='sm'>
                {detailEvent && <Stack spacing={1} sx={{ p: 1 }}>
                    <EventDetial
                        key={detailEvent.uuid}
                        data={detailEvent}
                        isPending={patchMutation.isPending || deleteEventMutation.isPending || subPending}
                        projects={projects}
                        projectUUID={data.uuid}
                        onDelete={() => deleteEventMutation.mutate({ uuid: detailEvent.uuid })}
                        onCancel={() => setDetailEvent(null)}
                        onSubmit={(patch, targetProject) => {
                            // 字段与去向都没改（子任务是即时保存的）= 直接关弹窗
                            if (Object.keys(patch).length === 0 && targetProject === undefined) { setDetailEvent(null); return }
                            patchMutation.mutate({ uuid: detailEvent.uuid, patch, targetProject })
                        }}
                        onAddSub={(name) => addSubMutation.mutate({ uuid: detailEvent.uuid, name })}
                        onToggleSub={(sub) => toggleSubMutation.mutate({ uuid: detailEvent.uuid, subUuid: sub.uuid, isFinished: !sub.is_finished })}
                        onUpdateSub={(subUuid, name) => updateSubMutation.mutate({ uuid: detailEvent.uuid, subUuid, name })}
                        onDeleteSub={(subUuid) => deleteSubMutation.mutate({ uuid: detailEvent.uuid, subUuid })}
                    />
                    {(patchMutation.isError || deleteEventMutation.isError || subError) && <Typography variant='body2' color='error' sx={{ px: 2, pb: 1 }}>
                        {String(patchMutation.error ?? deleteEventMutation.error ?? subError)}
                    </Typography>}
                </Stack>}
            </Dialog>
            {/* 添加事件弹窗：复用 EventDetial 的 add 模式，去向固定为本项目 */}
            <Dialog open={addDialogOpen} onClose={() => setAddDialogOpen(false)} fullWidth maxWidth='sm'>
                <Stack spacing={1} sx={{ p: 1 }}>
                    <EventDetial
                        mode='add'
                        data={EMPTY_EVENT}
                        isPending={addEventMutation.isPending}
                        onCancel={() => setAddDialogOpen(false)}
                        onSubmit={(patch) => {
                            // 什么都没填 = 放弃创建，直接关闭（避免误创建自动命名的空事件）
                            if (Object.keys(patch).length === 0) { setAddDialogOpen(false); return }
                            addEventMutation.mutate({ patch })
                        }}
                    />
                    {addEventMutation.isError && <Typography variant='body2' color='error' sx={{ px: 2, pb: 1 }}>
                        {String(addEventMutation.error)}
                    </Typography>}
                </Stack>
            </Dialog>
            {/* 项目编辑弹窗：改名 + 删除（项目内事件移入独立事件区） */}
            <Dialog open={projectEditOpen} onClose={closeProjectEdit} fullWidth maxWidth='xs'>
                <DialogContent>
                    <TextField
                        autoFocus
                        fullWidth
                        label='项目名称'
                        value={editProjectName}
                        onChange={(e) => setEditProjectName(e.target.value)}
                        onKeyDown={(e) => { if (e.key === 'Enter') saveProjectName() }}
                    />
                    {(renameProjectMutation.isError || removeProjectMutation.isError) && <Typography variant='body2' color='error' sx={{ mt: 1 }}>
                        {String(renameProjectMutation.error ?? removeProjectMutation.error)}
                    </Typography>}
                </DialogContent>
                <DialogActions>
                    <Button color='error' sx={{ mr: 'auto' }} disabled={removeProjectMutation.isPending} onClick={() => setConfirmRemove(true)}>删除项目</Button>
                    <Button onClick={closeProjectEdit}>取消</Button>
                    <Button
                        disabled={renameProjectMutation.isPending || editProjectName.trim() === '' || editProjectName === data.name}
                        onClick={saveProjectName}
                    >保存</Button>
                </DialogActions>
            </Dialog>
            {/* 删除项目确认 */}
            <Dialog open={confirmRemove} onClose={() => setConfirmRemove(false)} fullWidth maxWidth='xs'>
                <DialogContent>
                    <Typography>确认删除该项目？项目内所有事件将移入「未分组事件」。</Typography>
                </DialogContent>
                <DialogActions>
                    <Button onClick={() => setConfirmRemove(false)}>取消</Button>
                    <Button color='error' disabled={removeProjectMutation.isPending}
                        onClick={() => removeProjectMutation.mutate({ uuid: data.uuid })}
                    >删除</Button>
                </DialogActions>
            </Dialog>
        </Card>
    )
}
