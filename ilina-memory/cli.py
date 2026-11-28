from uuid import UUID
from .memory_manager import MemoryManager
from utils import REQUEST_USER, REQUEST_DEVICE


def login() -> None:
    """选一个用户——记忆树是按用户分目录存的（`config/<用户名>/memories`）"""
    username = input('用户名：').strip()
    if not username:
        print('用户名不能为空')
        return
    device = input('设备名（留空 = 用本机 DEVICE_NAME）：').strip() or None
    REQUEST_USER.set(username)
    REQUEST_DEVICE.set(device)
    print(f'当前身份：{username}　设备：{device or "(本机默认)"}')


mem = MemoryManager()

print('按用户分目录的记忆树调试器。命令：use / get root|get <uuid> / must list|add|remove')
login()

while True:
    ue = input('>>> ').strip().lower().split(' ')
    try:
        if ue[0] == 'use':
            login()
        elif ue[0] == 'get':
            if ue[1] == 'root':
                print(mem.get_root())
            else:
                print(mem.get_node(ue[1]))
        elif ue[0] == 'must':
            match ue[1]:
                case 'list':
                    for uuid in mem.metadata_loader.readonly().must_read_memories:
                        print(uuid)
                case 'add':
                    with mem.metadata_loader as metadata:
                        node = mem._get_node_by_uuid(ue[2]).readonly()
                        metadata.must_read_memories.append(node.uuid)
                case 'remove':
                    with mem.metadata_loader as metadata:
                        del metadata.must_read_memories[metadata.must_read_memories.index(UUID(ue[2]))]
        else:
            pass
    except Exception as e:
        print(e)
