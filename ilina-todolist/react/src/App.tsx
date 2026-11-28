import { useState } from 'react'
import { Stack, Box } from "@mui/material";
import { useQuery } from "@tanstack/react-query";

import { EventChart } from "./EventChart";
import { EventListCard } from "./EventListCard";
import type { EventData, ProjectData } from "./DataModel";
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
  // 「显示已完成」开关：独立区/全部/项目列表统一走后端 include_finished，queryKey 带上开关状态
  const [showFinished, setShowFinished] = useState(false)
  const projects = useQuery<ProjectData[]>({ queryKey: ['projects', showFinished], queryFn: () => fetchProjects(showFinished) })
  const indeps = useQuery<EventData[]>({ queryKey: ['indepences', showFinished], queryFn: () => fetchIndependences(showFinished) })
  const all = useQuery<EventData[]>({ queryKey: ['all', showFinished], queryFn: () => fetchAll(showFinished) })
  return (
    <Box sx={{ px: 12, py: 4 }}>
      <Stack spacing={2}>
        {all.data && <Stack direction={'row'} sx={{ justifyContent: 'space-between' }} spacing={2}>
          <EventChart events={all.data.filter((item) => (item.urgency != 0 || item.importance != 0))} />
          <ProjectCard sx={{ flex: 1 }} projects={projects.data} />
          <InfoCard sx={{ flex: 1 }} showFinished={showFinished} onToggleShowFinished={setShowFinished} />
        </Stack>}
        {indeps.data && <EventListCard 
          key={'indpendent'}
          events={indeps.data} 
          title="未分组事件" 
          projectUUID=""
        />}
        {projects.data && projects.data.map(proj => <EventListCard 
          key={proj.uuid}
          id={`project-${proj.uuid}`}
          events={Object.values(proj.events)} 
          title={`项目：${proj.name}`} 
          projectUUID={proj.uuid}
          projectName={proj.name}
        />)}
      </Stack>
    </Box>
  )
}