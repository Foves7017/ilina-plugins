import type { SxProps, Theme } from '@mui/material'
import { Card, CardContent, FormControlLabel, MenuItem, Stack, Switch, TextField, Typography } from '@mui/material'

/** 自动刷新可选的间隔（毫秒） */
export const INTERVALS = [500, 1000, 5000]

type SummaryCardProps = {
    /** 透传给 Card 的 sx（如 flex 布局） */
    sx?: SxProps<Theme>
    /** 进度条总数 */
    total: number
    /** 已完成的条数（value ≥ 1） */
    finished: number
    /** 平均进度，0 ~ 1 */
    average: number
}

/** 概览卡：总数 / 已完成 / 平均进度 */
export function SummaryCard({ sx, total, finished, average }: SummaryCardProps) {
    return (
        <Card sx={sx}>
            <CardContent>
                <Stack spacing={1}>
                    <Typography variant="subtitle1">概览</Typography>
                    <Typography variant="body2" color="text.secondary">
                        共 {total} 条 · 已完成 {finished} 条
                    </Typography>
                    <Typography variant="body2" color="text.secondary">
                        平均进度 {Math.round(average * 100)}%
                    </Typography>
                </Stack>
            </CardContent>
        </Card>
    )
}

type ControlCardProps = {
    /** 透传给 Card 的 sx（如 flex 布局） */
    sx?: SxProps<Theme>
    /** 是否自动刷新 */
    autoRefresh: boolean
    onToggleAutoRefresh: (value: boolean) => void
    /** 自动刷新间隔（毫秒） */
    interval: number
    onChangeInterval: (value: number) => void
    /** 上一次请求是否失败 */
    isError: boolean
}

/** 控制卡：自动刷新开关 + 间隔选择 + 状态 */
export function ControlCard({
    sx, autoRefresh, onToggleAutoRefresh, interval, onChangeInterval, isError,
}: ControlCardProps) {
    return (
        <Card sx={sx}>
            <CardContent>
                <Stack direction="row" spacing={2} sx={{ alignItems: 'center', flexWrap: 'wrap' }}>
                    <FormControlLabel
                        control={
                            <Switch
                                checked={autoRefresh}
                                onChange={(_, checked) => onToggleAutoRefresh(checked)}
                            />
                        }
                        label="自动刷新"
                    />
                    <TextField
                        select
                        size="small"
                        label="间隔"
                        value={interval}
                        disabled={!autoRefresh}
                        onChange={(e) => onChangeInterval(Number(e.target.value))}
                        sx={{ width: 110 }}
                    >
                        {INTERVALS.map(ms => (
                            <MenuItem key={ms} value={ms}>{ms / 1000} 秒</MenuItem>
                        ))}
                    </TextField>
                    <Typography variant="body2" color={isError ? 'error' : 'text.secondary'}>
                        {isError ? '连接失败' : ''}
                    </Typography>
                </Stack>
            </CardContent>
        </Card>
    )
}
