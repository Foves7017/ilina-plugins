import type { SxProps, Theme } from "@mui/material"
import { Card, CardContent, Typography, FormControlLabel, Switch, Stack, Button, Dialog, DialogContent, DialogActions, TextField } from "@mui/material"
import { useState } from "react"
import { useMutation, useQueryClient } from "@tanstack/react-query"

import type { ProjectData } from "./DataModel"

type InfoCardProps = {
    /** 透传给 Card 的 sx（如 flex 布局） */
    sx?: SxProps<Theme>
    /** 是否显示已完成事件 */
    showFinished: boolean
    /** 切换「显示已完成」 */
    onToggleShowFinished: (value: boolean) => void
    /** 手机端：字号收一档 */
    compact?: boolean
}

export function InfoCard({ sx, showFinished, onToggleShowFinished, compact = false }: InfoCardProps) {
    return (
        <Card sx={sx}>
            <CardContent>
                <Stack spacing={2}>
                    <FormControlLabel
                        control={
                            <Switch
                            checked={showFinished}
                            onChange={(_, checked) => onToggleShowFinished(checked)}
                            />
                        }
                        label="显示已完成"
                        />
                    <Typography variant={compact ? 'body2' : 'body1'}>正在建设中...</Typography>
                </Stack>
            </CardContent>
        </Card>
    )
}

type ProjectCardProps = {
    /** 透传给 Card 的 sx（如 flex 布局） */
    sx?: SxProps<Theme>
    projects: ProjectData[] | undefined
}

export function ProjectCard({ sx, projects }: ProjectCardProps) {
    // 点击项目名：滚动到对应的项目卡片（App.tsx 里 EventListCard 的 id = project-{uuid}）
    const scrollToProject = (uuid: string) => {
        document.getElementById(`project-${uuid}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    }

    // “新建项目”弹窗
    const [createOpen, setCreateOpen] = useState(false)
    const [newProjectName, setNewProjectName] = useState('')
    const queryClient = useQueryClient()
    const createProjectMutation = useMutation({
        mutationFn: async (name?: string) => {
            const res = await fetch('/events/projects', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                // 名字留空时不带字段 → 后端自动生成默认名
                body: JSON.stringify(name ? { name } : {}),
            })
            if (!res.ok) throw new Error(`创建项目失败：HTTP ${res.status}`)
            return res.json()
        },
        onSuccess: () => {
            setCreateOpen(false)
            setNewProjectName('')
            queryClient.invalidateQueries()
        },
    })

    const submitCreate = () => {
        const trimmed = newProjectName.trim()
        createProjectMutation.mutate(trimmed === '' ? undefined : trimmed)
        setCreateOpen(false)
        setNewProjectName('')
    }

    return (
        <>
            <Card sx={sx}>
                <CardContent>
                    <Stack spacing={1}>
                        {projects && projects.map(proj => (
                            <Button variant='outlined' key={proj.uuid} onClick={() => scrollToProject(proj.uuid)}>{proj.name}</Button>
                        ))}
                        <Button variant='outlined' sx={{ borderStyle: 'dashed' }} onClick={() => setCreateOpen(true)}>+ 新建项目</Button>
                    </Stack>
                </CardContent>
            </Card>
            {/* 新建项目弹窗 */}
            <Dialog open={createOpen} onClose={() => setCreateOpen(false)} fullWidth maxWidth='xs'>
                <DialogContent>
                    <TextField
                        autoFocus
                        fullWidth
                        label='项目名称'
                        placeholder='留空则自动生成'
                        value={newProjectName}
                        onChange={(e) => setNewProjectName(e.target.value)}
                        onKeyDown={(e) => { if (e.key === 'Enter') submitCreate() }}
                    />
                    {createProjectMutation.isError && <Typography variant='body2' color='error' sx={{ mt: 1 }}>
                        {String(createProjectMutation.error)}
                    </Typography>}
                </DialogContent>
                <DialogActions>
                    <Button onClick={() => setCreateOpen(false)}>取消</Button>
                    <Button disabled={createProjectMutation.isPending} onClick={submitCreate}>添加</Button>
                </DialogActions>
            </Dialog>
        </>
    )
}
