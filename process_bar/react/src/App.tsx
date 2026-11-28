import { useEffect, useState } from 'react'
import { Alert, Box, Card, CardContent, Stack, Typography } from '@mui/material'
import { keepPreviousData, useQuery } from '@tanstack/react-query'

import type { BarsData } from './DataModel'
import { BarCard } from './BarCard'
import { ControlCard, SummaryCard } from './Panels'

async function fetchBars(): Promise<BarsData> {
    const res = await fetch('/process_bar/data')
    if (!res.ok) {
        throw new Error(`HTTP ${res.status}`)
    }
    return res.json()
}

export default function App() {
    // 自动刷新：默认开、1 秒一档（后端就是个内存字典，轮询毫无压力）
    const [autoRefresh, setAutoRefresh] = useState(true)
    const [refreshInterval, setRefreshInterval] = useState(1000)
    // 「N 秒前」需要一个走动的时钟
    const [now, setNow] = useState(() => Date.now())

    const { data, error, isError, dataUpdatedAt } = useQuery<BarsData>({
        queryKey: ['process_bar'],
        queryFn: fetchBars,
        // 关掉开关就不轮询。注意 refetchInterval 走的是 refetch()，不受 main.tsx 里 staleTime 5min 的限制
        refetchInterval: autoRefresh ? refreshInterval : false,
        // 轮询期间保留上一次的数据，避免卡片闪空
        placeholderData: keepPreviousData,
    })

    useEffect(() => {
        const timer = window.setInterval(() => setNow(Date.now()), 1000)
        return () => window.clearInterval(timer)
    }, [])

    // 后端返回 { label: { value, description } }，键的顺序＝创建顺序，这里直接照原顺序竖排
    const bars = Object.entries(data ?? {})
    const total = bars.length
    const finished = bars.filter(([, bar]) => bar.value >= 1).length
    const average = total === 0 ? 0 : bars.reduce((sum, [, bar]) => sum + bar.value, 0) / total
    const ago = dataUpdatedAt === 0 ? null : Math.max(0, Math.round((now - dataUpdatedAt) / 1000))

    return (
        <Box sx={{ px: 12, py: 4 }}>
            <Stack spacing={2}>
                {/* 标题栏 */}
                <Stack direction="row" sx={{ justifyContent: 'space-between', alignItems: 'flex-end' }}>
                    <Stack spacing={0.5}>
                        <Typography variant="h4" component="h1" color="primary">进度条</Typography>
                        <Typography variant="body2" color="text.secondary">
                            内存态 · 服务器重启即清空
                        </Typography>
                    </Stack>
                    <Typography variant="body2" color="text.secondary">
                        {ago === null
                            ? '尚未取到数据'
                            : `● 最后更新 ${new Date(dataUpdatedAt).toLocaleTimeString()}（${ago} 秒前）`}
                    </Typography>
                </Stack>

                {isError && (
                    <Alert severity="warning">
                        连接失败：{String(error)}（下面显示的是最后一次成功取到的数据）
                    </Alert>
                )}

                <Stack direction="row" spacing={2}>
                    <SummaryCard sx={{ flex: 1 }} total={total} finished={finished} average={average} />
                    <ControlCard
                        sx={{ flex: 2 }}
                        autoRefresh={autoRefresh}
                        onToggleAutoRefresh={setAutoRefresh}
                        interval={refreshInterval}
                        onChangeInterval={setRefreshInterval}
                        isError={isError}
                    />
                </Stack>

                {/* 空态：已经取到数据但一条都没有 */}
                {data !== undefined && total === 0 && (
                    <Card sx={{ borderStyle: 'dashed' }}>
                        <CardContent>
                            <Stack spacing={1}>
                                <Typography variant="subtitle1">还没有任何进度条</Typography>
                                <Typography variant="body2" color="text.secondary">
                                    让外部脚本上报就会出现在这里（页面 1 秒内刷新）：
                                </Typography>
                                <Typography variant="body2" sx={{ fontFamily: 'monospace' }}>
                                    POST /process_bar/create?label=demo
                                </Typography>
                                <Typography variant="body2" sx={{ fontFamily: 'monospace' }}>
                                    POST /process_bar/update?label=demo&new_value=0.5&description=说明
                                </Typography>
                            </Stack>
                        </CardContent>
                    </Card>
                )}

                {/* 一条进度条＝一张卡，竖排 */}
                {bars.map(([label, bar]) => (
                    <BarCard key={label} label={label} data={bar} />
                ))}
            </Stack>
        </Box>
    )
}
