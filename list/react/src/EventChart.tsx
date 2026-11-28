import { ScatterChart } from '@mui/x-charts/ScatterChart'
import { Card, CardContent } from '@mui/material'
import { ChartsReferenceLine, useItemTooltip } from '@mui/x-charts'
import { ChartsTooltipContainer } from '@mui/x-charts/ChartsTooltip'

import theme from './theme'
import type { EventData } from './DataModel'

type EventChartProps = {
    events: EventData[]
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

export function EventChart({ events }: EventChartProps) {
    const data = events.map(event => ({x: event.importance, y: event.urgency, id: event.name, label: event.name}))
    return (
        <Card>
            <CardContent>
                <ScatterChart
                    height={600}
                    width={600}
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
                </ScatterChart>
            </CardContent>
        </Card>
    )
}
