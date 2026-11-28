# 重新设置所有节点的 is_active 属性。**对每个用户各跑一遍**（记忆树按用户分目录）。
#
# 规则：从根节点沿 children 递归可达的节点 → True；出现在别人 modify_history 里的旧版本 → False。
# 跑完会列出「磁盘上存在但一次都没走到」的节点——这类节点是树断链的证据（父节点已不是活跃版本），
# 脚本修不了它们，必须人工重新挂回树上。
#
# 用法（项目根目录）：.venv\Scripts\python.exe -m plugins.memory._modify._reset_is_active
# 校验（跑完后）：.venv\Scripts\python.exe .ilina\_工具\memory_tree_check.py
#
# ⚠️ 2026-11-28 起本插件的 modify_node 改成**原地修改**（UUID 不变），不再产生
#    is_active=False 的历史节点，所以本脚本对新数据没有意义——它只对**旧格式**的数据
#    （IlinaGUI-IV 那份还在用旧机制的树）有用。历史版本现在存在 memories_history/ 里，
#    用 memory_get_history 读。

from pathlib import Path
import json
import sys
from uuid import UUID

sys.path.insert(0, str(Path(__file__).resolve().parents[3]))  # 项目根，供 plugins.* 导入

from utils import CONFIG_PATH, REQUEST_USER, REQUEST_DEVICE
from plugins.memory.data_model import MEMORY_DIRNAME, memory_folder
from plugins.memory.memory_manager import MemoryManager


def list_users() -> list[str]:
    """所有已经有记忆树的用户（`CONFIG_PATH/<用户名>/memories` 存在）"""
    if not CONFIG_PATH.is_dir():
        return []
    return sorted(
        item.name for item in CONFIG_PATH.iterdir()
        if item.is_dir() and (item/MEMORY_DIRNAME).is_dir()
    )


def run_for_user(username: str) -> None:
    """对单个用户的记忆树重算 is_active"""
    REQUEST_USER.set(username)
    REQUEST_DEVICE.set(None)  # 别把上一个用户循环残留的上下文带进来

    manager = MemoryManager()
    folder = memory_folder()

    visited: dict[UUID, bool] = {}
    conflicts: list[UUID] = []
    progress = {'done': 0}
    total = len([p for p in folder.rglob('*.json') if p.name != 'metadata.json'])

    def reset_is_active(node_uuid: UUID, active: bool) -> None:
        if node_uuid in visited:
            if visited[node_uuid] != active:
                conflicts.append(node_uuid)
                print(f'\n⚠ 结构歧义：{node_uuid} 同时被要求 active={visited[node_uuid]} 与 {active}')
            return
        visited[node_uuid] = active

        with manager._get_node_by_uuid(node_uuid) as node:
            progress['done'] += 1
            print(f'[{progress["done"]}/{total}] {node_uuid} -> is_active={active}      ', end='\r')
            node.is_active = active
            if active:
                history_uuids = [v for v in node.modify_history.values() if isinstance(v, UUID)]
                for child in node.children:
                    reset_is_active(child, True)
                for history in history_uuids:
                    reset_is_active(history, False)

    def report_unvisited() -> None:
        """报告磁盘上存在、但本次没有走到的节点（不可达且无人引用）"""
        on_disk = {p.stem: p for p in folder.rglob('*.json') if p.name != 'metadata.json'}
        missing = sorted(set(on_disk) - {str(u) for u in visited})
        print()
        if not missing:
            print(f'全部 {total} 个节点都已处理，没有漏网节点。')
            return
        print(f'⚠ 有 {len(missing)} 个节点没被走到（不在活跃树里，也不是任何人的历史版本）：')
        for uuid_str in missing:
            path = on_disk[uuid_str]
            try:
                raw = json.loads(path.read_text('utf-8'))
                print(f'  - [{uuid_str}] {raw.get("title")!r}')
                print(f'    parent={raw.get("parent")}  is_active={raw.get("is_active", "字段缺失（读取时按 True 兜底）")}')
            except Exception as error:  # noqa: BLE001
                print(f'  - [{uuid_str}] 文件读取失败：{error}')
        print('  处理办法：确认它的正确父节点后用 memory_move_node 移回去，再重跑本脚本。')

    reset_is_active(manager.metadata_loader.readonly().root_memory, True)
    report_unvisited()
    print(f'完成：访问 {len(visited)} 个节点，冲突 {len(conflicts)} 个。')


def main() -> None:
    users = list_users()
    if not users:
        print(f'没有找到任何记忆树（{CONFIG_PATH}/<用户名>/{MEMORY_DIRNAME}）。')
        return
    print(f'共 {len(users)} 个用户：{", ".join(users)}\n')
    for username in users:
        print(f'═══ {username} ═══')
        try:
            run_for_user(username)
        except Exception as error:  # noqa: BLE001
            print(f'!! 用户 {username} 处理失败：{error}')
        print()


main()
