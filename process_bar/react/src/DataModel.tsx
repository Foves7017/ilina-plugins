// 数据模型：与后端 plugins/process_bar/index.py 的 HTTP API 响应一一对应

/** 单个进度条：GET /process_bar/data 响应里每个 label 对应的值 */
export type BarData = {
    /** 进度，0.0 ~ 1.0 */
    value: number
    /** 说明文字，可能为空串 */
    description: string
}

/** GET /process_bar/data 响应：label → 进度条；键的顺序＝后端创建顺序 */
export type BarsData = Record<string, BarData>
