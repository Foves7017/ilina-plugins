import { Card, CardContent, Chip, LinearProgress, Stack, Tooltip, Typography } from '@mui/material'

import type { BarData } from './DataModel'

type BarCardProps = {
    /** 进度条标签：卡片标题，也是它在后端的唯一键 */
    label: string
    data: BarData
    /** 透传给 Card 的 sx */
    sx?: import('@mui/material').SxProps<import('@mui/material').Theme>
}

/** 一条进度条＝一张卡：标题／百分比（或完成标记）、说明文字、进度条本体 */
export function BarCard({ label, data, sx }: BarCardProps) {
    const percent = Math.round(data.value * 100)
    const isDone = data.value >= 1
    return (
        <Card variant="outlined" sx={sx}>
            <CardContent>
                <Stack spacing={1}>
                    {/* 第一行：标签 + 右侧百分比（100% 时换成完成标记） */}
                    <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
                        <Tooltip title={label}>
                            <Typography variant="subtitle1" noWrap color="primary" sx={{ flex: 1, minWidth: 0 }}>
                                {label}
                            </Typography>
                        </Tooltip>
                        {isDone
                            ? <Chip label="✓ 完成" size="small" color="success" variant="outlined" />
                            : <Typography
                                variant="body2"
                                color="text.secondary"
                                sx={{ fontVariantNumeric: 'tabular-nums' }}
                            >
                                {percent}%
                            </Typography>}
                    </Stack>

                    {/* 第二行：说明（为空则不占位） */}
                    {data.description !== '' && (
                        <Tooltip title={data.description}>
                            <Typography variant="body2" color="text.secondary" noWrap>
                                {data.description}
                            </Typography>
                        </Tooltip>
                    )}

                    {/* 第三行：进度条本体 */}
                    <LinearProgress
                        variant="determinate"
                        value={percent}
                        color={isDone ? 'success' : 'primary'}
                        sx={{
                            height: 8,
                            borderRadius: 4,
                            '& .MuiLinearProgress-bar': { borderRadius: 4 },
                        }}
                    />
                </Stack>
            </CardContent>
        </Card>
    )
}
