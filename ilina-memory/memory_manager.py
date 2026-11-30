import threading
from pathlib import Path
from re import findall
from time import time

from FovesLog import getLogger, LoggedTask
from FovesConfig import ConfigLoader

from utils import *
from .data_model import *

class MemoryManager:
    def __init__(self, log=getLogger('记忆管理器')) -> None:
        """ 记忆管理器

        ⚠️ **构造时不碰磁盘**。它是 `Index.__init__` 里 new 出来的，那一刻在插件加载阶段，
           没有请求、`REQUEST_USER` 还是 None。任何按用户取路径的动作都会在这里抛
           `MissingIdentity`，然后被 `plugin_loader.init_plugin` 的 try/except 吞掉
           —— 表现为整个 memory 插件静默消失（11 个工具全没、端口照通）。

        每个用户第一次被访问时才建树，见 `_ensure_tree()`。
        """
        self.log = log
        # 建树不是线程安全的（两个请求同时发现 metadata 不存在 → 建两棵树，后写的把前写的打成孤儿），
        # 所以按用户加锁。已建过的用户进 `_booted` 短路，省掉每次 stat。
        self._boot_lock = threading.RLock()
        self._booted: set[str] = set()
        # 归档也要串行：「探测文件名 → 写入」这两步之间没锁的话，两个线程同一毫秒
        # 会挑到同一个历史文件名，后写的把前一个版本覆盖掉。
        self._archive_lock = threading.Lock()

    # ─────────────────────────── 按用户的 loader ───────────────────────────

    @property
    def metadata_loader(self) -> ConfigLoader:
        """当前用户的元信息 loader

        每次现建：`ConfigLoader` 只是 path + model_cls 的容器，开销可忽略，
        而缓存实例反而会和磁盘上的真实内容脱节（多进程/手工改文件时）。
        """
        self._ensure_tree()
        return ConfigLoader(metadata_path(), Metadata_v4)

    @property
    def root_memory_loader(self) -> ConfigLoader:
        """当前用户的根节点 loader"""
        return ConfigLoader(get_path(self.metadata_loader.readonly().root_memory), MemoryNode_v4)

    def _root_template(self) -> str:
        try:
            return (Path(__file__).parent/'root_memory_temp.md').read_text('UTF8')
        except FileNotFoundError:
            self.log.error('未找到根记忆模板，正在使用替代字符串')
            return '所有记忆的根'

    def _ensure_tree(self) -> None:
        """确保当前用户的记忆树存在（幂等）

        - metadata 不存在 → 建一份新的（root_memory = NULL_UUID）
        - metadata 存在但读不出来 → **直接抛**，绝不能用空元信息覆盖（会永久丢失 root_memory 指针）
        - root_memory 是 NULL_UUID → 用 `root_memory_temp.md` 建根节点
        """
        username = require_username()
        if username in self._booted:
            return

        with self._boot_lock:
            if username in self._booted:      # 等锁期间可能已被别的线程建好
                return

            path = metadata_path()
            with LoggedTask('加载元信息', self.log) as task:
                loader = ConfigLoader(path, Metadata_v4)
                if path.exists():
                    cfg = loader.readonly()
                else:
                    cfg = loader.overwrite(Metadata_v4(root_memory=NULL_UUID))
                    self.log.warning(f'未找到元信息 {path}，正在创建新的元信息')

                self.log.info(f'记忆树就绪（用户 {username}）版本 {cfg.version}，根 {cfg.root_memory}')

                if cfg.root_memory == NULL_UUID:
                    root_memory_node = MemoryNode_v4(title='根记忆', content=self._root_template(), parent=NULL_UUID)
                    ConfigLoader(get_path(root_memory_node.uuid), MemoryNode_v4).overwrite(root_memory_node)

                    with ConfigLoader(path, Metadata_v4) as metadata:
                        metadata.root_memory = root_memory_node.uuid
                    self.log.warning(f'正在创建新的根记忆：{root_memory_node.uuid}（用户 {username}）')

            self._booted.add(username)

    def _get_node_by_uuid(self, uuid: str|UUID) -> ConfigLoader:
        self._ensure_tree()
        if isinstance(uuid, str):
            uuid = UUID(uuid)
        path = get_path(uuid)
        if not path.exists():
            self.log.warning(f'记忆节点不存在：{uuid}（路径 {path}）')
            raise FileNotFoundError(f'不存在的记忆节点：{uuid}')
        else:
            self.log.debug(f'定位记忆节点：{uuid} -> {path}')
            return ConfigLoader(path, MemoryNode_v4)

    # ─────────────────────────── 历史版本 ───────────────────────────

    def _archive(self, node: MemoryNode_v4) -> Path:
        """把 node 的**当前状态**原样存进 `memories_history/<桶>/<uuid>.<毫秒>.json`

        ⚠️ 必须在任何写入之前调用：写坏了至少还有一份完整的旧版。
           归档本身失败就直接抛——没备份就别改。
        """
        with self._archive_lock:
            stamp = version_stamp()
            path = get_history_path(node.uuid, stamp)
            while path.exists():          # 同一毫秒里连改两次，往后挪一格
                stamp += 1
                path = get_history_path(node.uuid, stamp)
            ConfigLoader(path, MemoryNode_v4).overwrite(node)
        self.log.debug(f'已归档旧版本：{path.name}')
        return path

    @staticmethod
    def _change_note(old_node: MemoryNode_v4, new_node: MemoryNode_v4) -> str:
        """给 modify_history 写一句人话摘要"""
        parts = []
        if old_node.title != new_node.title:
            parts.append(f'标题「{old_node.title}」→「{new_node.title}」')
        if old_node.content != new_node.content:
            delta = len(new_node.content) - len(old_node.content)
            parts.append(f'正文 {len(old_node.content)}→{len(new_node.content)} 字（{delta:+d}）')
        return '；'.join(parts) or '内容未变'

    def get_history(self, uuid_str: str, version: str = '') -> str:
        """ 读某个记忆节点的历史版本。

        version 留空 → 列出这个节点有哪些历史版本（旧的在前）
        version 传毫秒时间戳 → 返回那一版的内容
        version 传 'latest' → 返回最近一版的内容

        历史版本存在 `memories_history/<桶>/<uuid>.<毫秒>.json`，不在树里、不参与遍历。
        """
        uuid = UUID(uuid_str) if isinstance(uuid_str, str) else uuid_str
        self._ensure_tree()
        paths = list_history_paths(uuid)

        if not version:
            if not paths:
                return f'节点 {uuid} 没有历史版本（从未被修改过）'
            lines = [f'节点 {uuid} 共 {len(paths)} 个历史版本（旧的在前）：']
            for p in paths:
                stamp = p.stem.rsplit('.', 1)[-1]
                when = datetime.fromtimestamp(int(stamp)/1000).strftime('%Y-%m-%d %H:%M:%S')
                lines.append(f' - [{stamp}] {when}')
            return '\n'.join(lines)

        if version == 'latest':
            if not paths:
                raise FileNotFoundError(f'节点 {uuid} 没有历史版本')
            path = paths[-1]
        else:
            try:
                path = get_history_path(uuid, int(version))
            except ValueError:
                raise ValueError(f'版本号必须是毫秒时间戳或 "latest"，收到 {version!r}')
            if not path.exists():
                raise FileNotFoundError(f'节点 {uuid} 没有版本 {version}')

        self.log.info(f'读取历史版本：{uuid} [{version}]')
        return str(ConfigLoader(path, MemoryNode_v4).readonly())

    def search(self, pattern: str, max_time: int=60) -> str:
        """ 在所有记忆中搜索对应的 pattern，可能非常耗时
        一般来说，如果你需要调用此工具，就说明你的记忆树存在缺陷，你应该修正记忆树的结构，使其可以通过层级关系直接定位。
        max_time: 设置最大超时时间，设置为 0 表示不限时。 
        """
        start_time = time()
        searched_uuids: list[UUID] = []
        search_queue: list[UUID] = [self.metadata_loader.readonly().root_memory]

        result = '搜索结果：\n'

        count = 0
        while len(search_queue) > 0:
            if max_time != 0 and time() - start_time > max_time:
                break

            node_uuid = search_queue[0]
            del search_queue[0]
            if node_uuid in searched_uuids:
                continue
            else:
                node = self._get_node_by_uuid(node_uuid).readonly()
                re_result = findall(pattern, node.content)
                if len(re_result) > 0:
                    result += f'记忆节点 [{node.uuid}]: {len(re_result)} 个结果\n'
                count += 1
                searched_uuids.append(node_uuid)
                for uuid, _ in node.children.items():
                    search_queue.append(uuid)

        result = f'在 {time()-start_time:.4f} 秒内搜索了 {count} 个记忆节点，' + result
        return result
    
    def get_node(self, uuid_str: str) -> str:
        """ 根据 UUID 读取记忆文件 """
        self.log.info(f'访问记忆：{uuid_str}')
        try:
            node = self._get_node_by_uuid(uuid_str).readonly()
        except Exception:
            self.log.exception(f'读取记忆失败：{uuid_str}')
            raise
        self.log.info(f'读取记忆成功：{node.uuid}「{node.title}」，子节点 {len(node.children)} 个')
        return str(node)
    
    def add_node(self, parent_uuid_str: str, title: str, content: str) -> str:
        """ 创建一个新的记忆节点，会返回新节点的内容。 """
        self.log.info(f'创建记忆：「{title}」，父节点 {parent_uuid_str}，正文 {len(content)} 字')
        try:
            parent = self._get_node_by_uuid(parent_uuid_str).readonly()

            new_node = MemoryNode_v4(title=title, content=content, parent=parent.uuid)

            with ConfigLoader(get_path(parent.uuid), MemoryNode_v4) as parent:
                if new_node.title in parent.children.values():
                    self.log.warning(f'在「{parent.title}」下已有同名记忆「{new_node.title}」，创建失败')
                    raise ValueError(f'在 {parent.title} 下已有同名记忆 "{new_node.title}"，创建失败')
                parent.children[new_node.uuid] = new_node.title

            ConfigLoader(get_path(new_node.uuid), MemoryNode_v4).overwrite(new_node)
        except Exception:
            self.log.exception(f'创建记忆「{title}」失败')
            raise

        self.log.info(f'记忆创建成功：「{new_node.title}」 {new_node.uuid}（父节点 {new_node.parent}）')
        return str(new_node)

    def add_link(self, node1_uuid_str: str, node2_uuid_str: str) -> str:
        """ 给两个节点设置为“相关节点”，不会改变节点的 UUID。这个操作是幂等的，当关系已经存在默认添加成功。 """
        self.log.info(f'建立关联：{node1_uuid_str} <-> {node2_uuid_str}')
        try:
            with self._get_node_by_uuid(node1_uuid_str) as node1:
                with self._get_node_by_uuid(node2_uuid_str) as node2:
                    existed = node2.uuid in node1.linked_nodes and node1.uuid in node2.linked_nodes
                    node1.linked_nodes[node2.uuid] = node2.title
                    node2.linked_nodes[node1.uuid] = node1.title
                    if not existed:
                        node1.modify_history[time()] = f'与 [{node2.uuid}]「{node2.title}」建立关联'
                        node2.modify_history[time()] = f'与 [{node1.uuid}]「{node1.title}」建立关联'
                        self.log.info(f'建立关联：「{node1.title}」{node1.uuid} <-> 「{node2.title}」{node2.uuid}')
                    else:
                        self.log.info(f'关联已存在，跳过历史记录（幂等）')
            return str(node1) + '\n\n' + str(node2)
        except Exception as e:
            self.log.exception(e)
            raise

    def remove_link(self, node1_uuid_str: str, node2_uuid_str: str) -> str:
        """ 移除两个节点的“相关节点”关系，不会改变节点的 UUID。当关系不存在时，会被视为移除成功。 """
        self.log.info(f'移除关联：{node1_uuid_str} <-> {node2_uuid_str}')
        try:
            with self._get_node_by_uuid(node1_uuid_str) as node1:
                with self._get_node_by_uuid(node2_uuid_str) as node2:
                    removed = node2.uuid in node1.linked_nodes or node1.uuid in node2.linked_nodes
                    node1.linked_nodes.pop(node2.uuid, None)
                    node2.linked_nodes.pop(node1.uuid, None)
                    if removed:
                        node1.modify_history[time()] = f'与 [{node2.uuid}]「{node2.title}」解除关联'
                        node2.modify_history[time()] = f'与 [{node1.uuid}]「{node1.title}」解除关联'
                        self.log.info(f'已移除关联：「{node1.title}」{node1.uuid} <-> 「{node2.title}」{node2.uuid}')
                    else:
                        self.log.info(f'关联本就不存在，视为移除成功（幂等）')
            return str(node1) + '\n\n' + str(node2)
        except Exception as e:
            self.log.exception(e)
            raise
    
    def move_node(self, uuid_str: str, new_parent_uuid_str: str) -> str:
        """ 将一个节点移动到另一个节点下，子节点会一并被移动 """
        self.log.info(f'移动记忆：{uuid_str} -> {new_parent_uuid_str}')
        try:
            with self._get_node_by_uuid(new_parent_uuid_str) as new_parent:
                with self._get_node_by_uuid(uuid_str) as node:
                    with self._get_node_by_uuid(node.parent) as old_parent:
                        self.log.info(f'「{node.title}」从 {old_parent.uuid}「{old_parent.title}」移动到 {new_parent.uuid}「{new_parent.title}」')
                        del old_parent.children[node.uuid]
                        new_parent.children[node.uuid] = node.title
                        node.parent = new_parent.uuid
                        node.modify_history[time()] = f'从 [{old_parent.uuid}] 移动到 [{new_parent.uuid}]'
        except Exception:
            self.log.exception(f'移动记忆失败：{uuid_str} -> {new_parent_uuid_str}')
            raise

        try:
            moved = self._get_node_by_uuid(uuid_str).readonly()
        except Exception:
            self.log.exception(f'移动后读回节点失败：{uuid_str}')
            raise
        self.log.info(f'移动完成：{moved.uuid}「{moved.title}」现在位于 {moved.parent}')
        return str(moved)

    def modify_node(self, uuid_str: str, new_str: str, old_str: str, new_title: str='') -> str:
        """ 修改一个已有的记忆节点的内容，会返回修改后的节点内容。

        **UUID 不变**（2026-11-28 起改成原地修改）：parent / children / linked_nodes /
        metadata 的必读指针全都不用动，改完只有这一个文件（标题变化时再加父节点）会落盘。

        改之前会把当前版本原样存进 `memories_history/`，文件名带毫秒时间戳，
        用 `memory_get_history` 可以列出来或读回某一版。

        当 old_str 为空时，会将 new_str 附加到正文末尾
        当 new_str 为空时，不会修改正文
        当 new_title 不为空时，new_title 会覆盖旧的标题。
        """
        self.log.info(f'修改记忆：{uuid_str}，模式：{"替换" if old_str else "追加"}')
        try:
            old_node = self._get_node_by_uuid(uuid_str).readonly()
        except Exception:
            self.log.exception(f'修改记忆失败：{uuid_str}（读取旧节点阶段）')
            raise

        try:
            if new_title and new_title != old_node.title:
                if new_title in self._get_node_by_uuid(old_node.parent).readonly().children.values():
                    raise ValueError(f'新的标题 “{new_title}” 和已有标题重复')

            # 1) 先归档旧版本，任何写入之前
            archived = self._archive(old_node)

            # 2) 算新正文
            if new_str:
                if old_str:
                    if old_str not in old_node.content:
                        self.log.warning(f'待替换内容未在「{old_node.title}」中出现，正文不会发生变化')
                    new_content = old_node.content.replace(old_str, new_str)
                else:
                    new_content = old_node.content + '\n' + new_str
            else:
                new_content = old_node.content

            # 3) 原地改：uuid / parent / children / linked_nodes 一个都不动
            new_node = old_node.model_copy(deep=True)
            new_node.title = new_title if new_title else old_node.title
            new_node.content = new_content
            new_node.modify_history[time()] = self._change_note(old_node, new_node)
            ConfigLoader(get_path(new_node.uuid), MemoryNode_v4).overwrite(new_node)

            # 4) 只有标题变了才动父节点——children 里存的是 uuid→标题
            if new_node.title != old_node.title:
                with self._get_node_by_uuid(old_node.parent) as parent:
                    parent.children[new_node.uuid] = new_node.title
                self.log.info(f'父节点已同步新标题：{old_node.title} -> {new_node.title}')
        except Exception:
            self.log.exception(f'修改记忆失败：{uuid_str}')
            raise

        self.log.info(f'修改完成：{new_node.uuid}「{new_node.title}」，正文 {len(old_node.content)} -> {len(new_node.content)} 字，旧版存为 {archived.name}')
        return str(new_node)

    def get_modify_history(self, uuid_str: str) -> str:
        """ 获取节点的修改记录（时间 + 这次改了什么）

        想看某一版的实际内容，用 `memory_get_history`。
        """
        self.log.info(f'查询修改历史：{uuid_str}')
        try:
            node = self._get_node_by_uuid(uuid_str).readonly()
        except Exception:
            self.log.exception(f'查询修改历史失败：{uuid_str}')
            raise
        self.log.info(f'「{node.title}」共有 {len(node.modify_history)} 条修改记录')
        result = ''
        for timestamp, note in node.modify_history.items():
            result += f'{datetime.fromtimestamp(timestamp).strftime('%Y年%m月%d日%H时%M分%S秒')}: {note}\n'
        return result

    def get_root(self) -> str:
        """ 查看根记忆 """
        self.log.info('访问根记忆')
        try:
            root = self.root_memory_loader.readonly()
        except Exception:
            self.log.exception('读取根记忆失败')
            raise
        self.log.info(f'根记忆：{root.uuid}「{root.title}」，子节点 {len(root.children)} 个')
        return str(root)

    def start(self) -> str:
        """ 加载记忆根和必须阅读的记忆 """
        self.log.info('访问初始概述')
        try:
            metadata = self.metadata_loader.readonly()
            # 设备名用请求头带来的那个：同一个用户可能从多台设备写记忆
            return f'当前设备名：{current_device()}\n' + '\n\n'.join(str(self._get_node_by_uuid(i).readonly()) for i in ([metadata.root_memory] + metadata.must_read_memories))
        except Exception:
            self.log.exception('加载初始概述失败')
            raise

    @property
    def root_uuid(self) -> UUID:
        return self.metadata_loader.readonly().root_memory
    
    def _get_list(self, start_node: UUID, filter_fn = lambda x: True) -> list[MemoryNode_v4]:
        """ 获取满足条件的节点列表。
        对于 filter_fn, 会传入节点信息。
        如果 filter 的结果是 False，则仅该节点不会出现在结果中，但如果其子节点满足条件，则会出现在列表中。 
    
        """
        node = self._get_node_by_uuid(start_node).readonly()
        
        if filter_fn(node):
            ret_list = [node]
        else:
            ret_list = []

        for child in node.children:
            ret_list += self._get_list(child, filter_fn)

        return ret_list

    def get_node_after(self, after_timestamp: float) -> str:
        """ 获取在某个时刻之后有更新的所有节点。
        Args:
            after_timestamp: 指定的时刻，需要是时间戳
        """
        ret_str = ''
        for node in self._get_list(self.root_uuid, lambda x: x.create_time > after_timestamp):
            ret_str += f'[{format_time(node.create_time)}][{node.uuid}] {node.title}\n'
        return ret_str
