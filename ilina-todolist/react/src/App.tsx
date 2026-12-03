import { useState } from 'react'
import { Stack, Box, useMediaQuery } from "@mui/material";
import { useTheme } from "@mui/material/styles";
import { useQuery } from "@tanstack/react-query";

import { EventChart } from "./EventChart";
import type { ProjectOption } from "./DataModel";
import type { EventData, ProjectData } from '@/ApiModel'
import { InfoCard, ProjectCard } from "./InfoCard";

import { PcProjectCard } from '@/Pc/ProjectCard/PcProjectCard'
import { PhoneProjectCard } from '@/Phone/ProjectCard/PhoneProjectCard'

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
  // < md（<900px）用手机版卡片，其余用 PC 版
  const isPhone = useMediaQuery(theme.breakpoints.down('md'))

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
        {/* 未分组事件：不是真项目，但同样按「项目卡」渲染（uuid 传 '' = 独立事件区；
            isProject={false} 隐藏改名/删项目入口，避免对空 uuid 发请求） */}
        {indeps.data && (isPhone
          ? <PhoneProjectCard
              key='independent'
              projectData={{ name: '未分组事件', uuid: '', events: indeps.data }}
              projects={projectOptions}
              isProject={false}
            />
          : <PcProjectCard
              key='independent'
              data={{ name: '未分组事件', uuid: '', events: indeps.data }}
              projects={projectOptions}
              isProject={false}
            />)}
        {/* 项目区：窄屏用手机版卡片，宽屏用 PC 版卡片（两者 id 都挂 project-{uuid}，供顶部按钮滚动定位） */}
        {projects.data && projects.data.map(proj => (
          isPhone
            ? <PhoneProjectCard key={proj.uuid} id={`project-${proj.uuid}`} projectData={proj} projects={projectOptions} />
            : <PcProjectCard key={proj.uuid} id={`project-${proj.uuid}`} data={proj} projects={projectOptions} />
        ))}
      </Stack>
    </Box>
  )
}
