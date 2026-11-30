import { ScatterChart } from '@mui/x-charts/ScatterChart'
import { Card, CardContent, Box, useTheme } from '@mui/material'
import { ChartsReferenceLine, useItemTooltip } from '@mui/x-charts'
import { ChartsTooltipContainer } from '@mui/x-charts/ChartsTooltip'
import { useEffect, useRef, useState } from 'react'

import type { EventData } from './DataModel'

type EventChartProps = {
    events: EventData[]
    /** 竖排（窄屏）：宽度跟卡片走、高度压到 360 以内；并排时保持 600×600 见方 */
    stacked?: boolean
}

// 自定义 tooltip：悬停时只显示事件名
function EventNameTooltip({ events }: { events: EventData[] }) {
    const tooltip = useItemTooltip<'scatter'>()
    if (!tooltip) return null
    const event = events[tooltip.identifier.dataIndex]
    if (!event) return null
    return (
        <ChartsTooltipContainer trigger="item">
            <div style={{ padding: '4px 8px', fontSize: 13 }}>
                {event.name}
            </div>
        </ChartsTooltipContainer>
    )
}

/**
 * 量出容器的实际宽度。
 * 散点图要显式给 width/height，写死 600 会在手机上横向溢出 —— 所以竖排时实测再喂给图表。
 */
function useBoxWidth() {
    const ref = useRef<HTMLDivElement | null>(null)
    const [width, setWidth] = useState(0)
    useEffect(() => {
        const el = ref.current
        if (!el) return
        const update = () => {
            const next = Math.floor(el.getBoundingClientRect().width)
            setWidth((prev) => (prev === next ? prev : next))
        }
        update()
        const observer = new ResizeObserver(update)
        observer.observe(el)
        return () => observer.disconnect()
    }, [])
    return [ref, width] as const
}

export function EventChart({ events, stacked = false }: EventChartProps) {
    const theme = useTheme()
    const [boxRef, boxWidth] = useBoxWidth()
    const data = events.map(event => ({x: event.importance, y: event.urgency, id: event.name, label: event.name}))
    // 竖排：见方（最高 360）；并排：维持原来的 600×600
    const size = stacked ? Math.max(0, Math.min(boxWidth, 360)) : 600
    const ready = !stacked || boxWidth > 0

    return (
        <Card sx={stacked ? { width: '100%' } : undefined}>
            <CardContent sx={{ '&:last-child': { pb: 2 } }}>
                <Box ref={boxRef} sx={{ width: '100%', display: 'flex', justifyContent: 'center' }}>
                    {ready && <ScatterChart
                        height={size}
                        width={size}
                        slotProps={{ tooltip: { trigger: 'none' } }}
                        xAxis={[{ min: -1, max: 1, disableLine: true, disableTicks: true, tickLabelStyle: {display: 'none'}}]}
                        yAxis={[{ min: -1, max: 1, disableLine: true, disableTicks: true, tickLabelStyle: {display: 'none'}}]}
                        series={[
                            {
                                data
                            }
                        ]}
                    >
                        <ChartsReferenceLine x={0} lineStyle={{ stroke: theme.palette.divider }}/>
                        <ChartsReferenceLine y={0} lineStyle={{ stroke: theme.palette.divider }}/>
                        <EventNameTooltip events={events}/>
                    </ScatterChart>}
                </Box>
            </CardContent>
        </Card>
    )
}
