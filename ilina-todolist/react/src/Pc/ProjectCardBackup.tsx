// PC 端项目卡片：从 ../EventListCard.tsx 复制而来（原文件保留不动）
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
} from "@mui/material";
import { DataGrid } from '@mui/x-data-grid'
import type { GridColDef } from "@mui/x-data-grid";
import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";

import { EventDetial } from "../EventDetial";
import type { EventData, EventPatchBody, ProjectOption, SubEventData } from "../DataModel";

const timeFmt = new Intl.DateTimeFormat('zh-CN')

// 新建事件的空白模板：EventDetial 以 data 初始化受控状态，add 模式喂它
const EMPTY_EVENT: EventData = {
    name: '', uuid: '', is_finished: false, description: '',
    subevents: [], create_time: 0, pred_time: null, deadline: null, importance: 0, urgency: 0,
}

type GridFinishButtonProps = {
    id: string
    isPending: boolean
    onToggle: (id: string) => void
}

function GridFinishButton({ id, isPending, onToggle }: GridFinishButtonProps) {
    return <Button size="small" disabled={isPending} onClick={() => onToggle(id)}>完成</Button>
}

type GridSubEventButtonProps = {
    id: string
    num: number
    onOpen: (id: string) => void
}

function GridSubEventButton({ id, num, onOpen }: GridSubEventButtonProps) {
    return <Button size="small" onClick={() => onOpen(id)}>{`${num} 个`}</Button>
}

type ProjectCardProps = {
    /** 根元素的 DOM id（项目列表点击滚动定位用） */
    id?: string
    isAppendable?: boolean
    title: string
    events: EventData[]
    projectUUID: string
    /** 项目名（项目卡片传，用于「编辑项目」；未分组卡片不传） */
    projectName?: string
    /** 手机端：表格只留「完成 / 事件 / 子任务」三列 */
    compact?: boolean
    /** 项目候选（事件详情里「所属项目」下拉用；缺省 = 不显示该下拉） */
    projects?: ProjectOption[]
}

// projectUUID：项目卡片传项目 uuid（「添加」→ 挂入该项目，「编辑项目」可用），未分组事件卡片传 ""（→ 独立事件区）
export function ProjectCard({ id, title, events, isAppendable=true, projectUUID, projectName, compact=false, projects }: ProjectCardProps) {
    // 详情弹窗：当前正在查看/编辑的事件（null = 关闭）
    const [detailEvent, setDetailEvent] = useState<EventData | null>(null)
    // 添加弹窗（复用 EventDetial 的 add 模式）
    const [addDialogOpen, setAddDialogOpen] = useState(false)
    // 项目编辑弹窗（改名 + 删除）；projectName 受控 + 删除确认
    const [projectEditOpen, setProjectEditOpen] = useState(false)
    const [editProjectName, setEditProjectName] = useState('')
    const [confirmRemove, setConfirmRemove] = useState(false)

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

    // 行内「完成」按钮：切换事件完成状态（toggle 并入 PATCH），成功后失效缓存重新拉取刷新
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

    // 添加事件：POST /events/event。去向由卡片的 projectUUID 决定（"" = 独立事件区）
    const addEventMutation = useMutation({
        mutationFn: async ({ patch }: { patch: EventPatchBody }) => {
            const res = await fetch('/events/event', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    ...patch,
                    ...(projectUUID ? { project_uuid: projectUUID } : {}),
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

    const toggleEvent = (id: string) => {
        const event = events.find((item) => item.uuid === id)
        if (event) toggleEventMutation.mutate({ uuid: event.uuid, isFinished: !event.is_finished })
    }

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
        setEditProjectName(projectName ?? '')
        setConfirmRemove(false)
        setProjectEditOpen(true)
    }

    const closeProjectEdit = () => {
        setProjectEditOpen(false)
        setConfirmRemove(false)
    }

    const saveProjectName = () => {
        if (editProjectName.trim() === '' || editProjectName === projectName) return
        renameProjectMutation.mutate({ uuid: projectUUID, name: editProjectName.trim() })
    }

    // 添加子任务：POST /events/event/{uuid}/sub，成功后弹窗不关，把新子任务本地追加进详情卡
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

    // 切换子任务完成状态：PATCH .../sub/{sub_uuid}（body: is_finished）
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

    // 所有子任务操作的合计状态（详情卡按钮统一防重复提交）
    const subPending = addSubMutation.isPending || toggleSubMutation.isPending
        || updateSubMutation.isPending || deleteSubMutation.isPending
    const subError = addSubMutation.error ?? toggleSubMutation.error
        ?? updateSubMutation.error ?? deleteSubMutation.error

    const openDetail = (id: string) => {
        const event = events.find((item) => item.uuid === id)
        if (event) setDetailEvent(event)
    }

    const rows = events.map(event => ({
        id: event.uuid,
        name: event.name, 
        description: event.description,
        createTime: timeFmt.format(event.create_time*1000),
        predTime: event.pred_time ? timeFmt.format(event.pred_time*1000) : '',
        deadline: event.deadline ? timeFmt.format(event.deadline*1000) : '',
        importance: event.importance,
        urgency: event.urgency,
        subevent: event.subevents.length,
        isFinished: event.is_finished,
    }))

    const fullColumns: GridColDef[] = [
      { field: 'button',      headerName: '',         flex: 0.75, align: 'center', headerAlign: 'center', filterable: false, sortable: false, disableColumnMenu: true, renderCell: params => params.row.isFinished ? null : <GridFinishButton id={params.row.id} isPending={toggleEventMutation.isPending} onToggle={toggleEvent}/>},
      { field: 'name',        headerName: '事件',     flex: 2,   },
      { field: 'description', headerName: '描述',     flex: 2,   sortable: false},
      { field: 'subevent',    headerName: '子任务',   flex: 0.75, align: 'center', headerAlign: 'center', filterable: false, sortable: false, disableColumnMenu: true, renderCell: params => <GridSubEventButton id={params.row.id} num={params.value} onOpen={openDetail}/>},
      { field: 'createTime',  headerName: '创建时间', flex: 1,   align: 'center', headerAlign: 'center', sortable: false},
      { field: 'predTime',    headerName: '预计完成', flex: 1,   align: 'center', headerAlign: 'center', sortable: false},
      { field: 'deadline',    headerName: '截止时间', flex: 1,   align: 'center', headerAlign: 'center', sortable: false},
      { field: 'importance',  headerName: '重要性',   flex: 0.5, align: 'center', headerAlign: 'center', filterable: false},
      { field: 'urgency',     headerName: '紧急性',   flex: 0.5, align: 'center', headerAlign: 'center', filterable: false},
    ]

    // 手机端只保留三列（完成 / 事件 / 子任务）——描述、三个时间、重要紧急在窄屏挤不下
    const COMPACT_FLEX: Record<string, number> = { button: 1, name: 2, subevent: 1 }
    const columns = compact
        ? fullColumns.filter((col) => col.field in COMPACT_FLEX).map((col) => ({ ...col, flex: COMPACT_FLEX[col.field] }))
        : fullColumns

    return (
        <Card id={id}>
            <CardContent>
                <Stack spacing={1}>
                    {/* 标题行 */}
                        <Typography variant={compact ? 'h6' : 'h5'}>{title}</Typography>
                    {/* 图表行 */}
                    <DataGrid 
                        rows={rows}
                        columns={columns}
                        density={compact ? 'compact' : 'standard'}
                        hideFooter
                        getRowClassName={(params) => params.row.isFinished ? 'row-finished' : ''}
                        sx={{
                            // 已完成行整行文字用次级色（特异性压过 DataGrid 默认 cell 颜色）
                            '& .MuiDataGrid-row.row-finished .MuiDataGrid-cell': {
                                color: 'text.secondary',
                            },
                            // 手机端：收窄单元格左右内边距，否则「完成」按钮会被挤掉
                            ...(compact && {
                                '& .MuiDataGrid-cell': { px: 1 },
                                '& .MuiDataGrid-columnHeader': { px: 1 },
                                // MUI Button 默认 min-width:64px，窄列里会撑成省略号；这两列的按钮不需要那个下限
                                '& .MuiDataGrid-cell .MuiButton-root': { minWidth: 0, px: 0.75 },
                            }),
                        }}
                    />
                    {/* 控制区 */}
                    {isAppendable && <Stack 
                        direction={'row'}
                        sx={{
                            justifyContent: 'space-between'
                        }}
                    >
                        <Stack direction={'row'}> 
                            <Button onClick={() => setAddDialogOpen(true)}>添加</Button>
                        </Stack>
                        {projectUUID && <Button onClick={openProjectEdit}>编辑项目</Button>}
                    </Stack>}
                </Stack>
            </CardContent>
            {/* 事件详情弹窗 */}
            <Dialog open={detailEvent !== null} onClose={() => setDetailEvent(null)} fullWidth maxWidth='sm'>
                {detailEvent && <Stack spacing={1} sx={{ p: 1 }}>
                    <EventDetial 
                        key={detailEvent.uuid}
                        data={detailEvent}
                        isPending={patchMutation.isPending || deleteEventMutation.isPending || subPending}
                        projects={projects}
                        projectUUID={projectUUID}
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
            {/* 添加事件弹窗：复用 EventDetial 的 add 模式，去向由 projectUUID 决定 */}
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
            {/* 项目编辑弹窗：改名 + 删除（仅项目卡片，projectUUID 非空时入口可见） */}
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
                        disabled={renameProjectMutation.isPending || editProjectName.trim() === '' || editProjectName === projectName}
                        onClick={saveProjectName}
                    >保存</Button>
                </DialogActions>
            </Dialog>
            {/* 删除项目确认（项目内事件移入独立区，不级联删除） */}
            <Dialog open={confirmRemove} onClose={() => setConfirmRemove(false)} fullWidth maxWidth='xs'>
                <DialogContent>
                    <Typography>确认删除该项目？项目内所有事件将移入「未分组事件」。</Typography>
                </DialogContent>
                <DialogActions>
                    <Button onClick={() => setConfirmRemove(false)}>取消</Button>
                    <Button color='error' disabled={removeProjectMutation.isPending}
                        onClick={() => removeProjectMutation.mutate({ uuid: projectUUID })}
                    >删除</Button>
                </DialogActions>
            </Dialog>
        </Card>
    )
}
