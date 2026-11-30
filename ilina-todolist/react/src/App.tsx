import { useState } from 'react'
import { Stack, Box, useMediaQuery } from "@mui/material";
import { useTheme } from "@mui/material/styles";
import { useQuery } from "@tanstack/react-query";

import { EventChart } from "./EventChart";
import { EventListCard } from "./EventListCard";
import type { EventData, ProjectData, ProjectOption } from "./DataModel";
import { InfoCard, ProjectCard } from "./InfoCard";

async function fetchProjects(showFinished: boolean): Promise<ProjectData[]> {
  const res = await fetch(`/events/projects?include_finished=${showFinished}`)
  // const res = await fetch('/events/quick')
  if (!res.ok) {
    throw new Error(`请求失败：HTTP ${res.status}`);
  }
  return res.json();
}

async function fetchIndependences(showFinished: boolean): Promise<EventData[]> {
  const res = await fetch(`/events/list?include_finished=${showFinished}`)
  // const res = await fetch('/events/quick')
  if (!res.ok) {
    throw new Error(`请求失败：HTTP ${res.status}`);
  }
  return res.json();
}

async function fetchAll(showFinished: boolean): Promise<EventData[]> {
  const res = await fetch(`/events/all?include_finished=${showFinished}`)
  // const res = await fetch('/events/quick')
  if (!res.ok) {
    throw new Error(`请求失败：HTTP ${res.status}`);
  }
  return res.json();
}

export default function App() {
  const theme = useTheme()
  // 顶部三块（散点图 / 项目 / 信息卡）并排至少要 ~1200px 才不挤，窄屏一律竖排
  const stackedTop = useMediaQuery(theme.breakpoints.down('lg'))
  // 手机：事件表格只保留「完成 / 事件 / 子任务」三列，其余列在窄屏只会挤成一团
  const compactTable = useMediaQuery(theme.breakpoints.down('md'))

  // 「显示已完成」开关：独立区/全部/项目列表统一走后端 include_finished，queryKey 带上开关状态
  const [showFinished, setShowFinished] = useState(false)
  const projects = useQuery<ProjectData[]>({ queryKey: ['projects', showFinished], queryFn: () => fetchProjects(showFinished) })
  const indeps = useQuery<EventData[]>({ queryKey: ['indepences', showFinished], queryFn: () => fetchIndependences(showFinished) })
  const all = useQuery<EventData[]>({ queryKey: ['all', showFinished], queryFn: () => fetchAll(showFinished) })

  // 竖排时每块都想撑满整行；并排时靠 flex 分宽度（竖排下 flex:1 会让高度被压扁，所以分开写）
  const sideCardSx = stackedTop ? { width: '100%' } : { flex: 1 }

  // 事件详情「所属项目」下拉的候选（项目列表未加载时为 undefined → 详情里不显示该下拉）
  const projectOptions: ProjectOption[] | undefined = projects.data?.map((p) => ({ uuid: p.uuid, name: p.name }))

  return (
    <Box sx={{ px: { xs: 1.5, sm: 2, md: 12 }, py: { xs: 2, md: 4 } }}>
      <Stack spacing={2}>
        {all.data && <Stack
          direction={stackedTop ? 'column' : 'row'}
          sx={{ justifyContent: 'space-between', alignItems: 'stretch' }}
          spacing={2}
        >
          <EventChart
            stacked={stackedTop}
            events={all.data.filter((item) => (item.urgency != 0 || item.importance != 0))}
          />
          <ProjectCard sx={sideCardSx} projects={projects.data} />
          <InfoCard sx={sideCardSx} showFinished={showFinished} onToggleShowFinished={setShowFinished} compact={compactTable} />
        </Stack>}
        {indeps.data && <EventListCard
          key={'indpendent'}
          events={indeps.data}
          title="未分组事件"
          projectUUID=""
          compact={compactTable}
          projects={projectOptions}
        />}
        {projects.data && projects.data.map(proj => <EventListCard
          key={proj.uuid}
          id={`project-${proj.uuid}`}
          events={Object.values(proj.events)}
          title={`项目：${proj.name}`}
          projectUUID={proj.uuid}
          projectName={proj.name}
          compact={compactTable}
          projects={projectOptions}
        />)}
      </Stack>
    </Box>
  )
}
