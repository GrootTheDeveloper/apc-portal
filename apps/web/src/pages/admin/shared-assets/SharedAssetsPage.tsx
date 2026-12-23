import { useState } from 'react'

import { AdminPanel } from '../../../components/AdminPanel'
import { AsyncState } from '../../../components/AsyncState'
import { Button } from '../../../components/Button'
import { pillClass } from '../../../components/buttonClass'
import { ConfirmDialog } from '../../../components/ConfirmDialog'
import { Icon } from '../../../components/Icon'
import { ListHead } from '../../../components/ListHead'
import { PersonAvatar } from '../../../components/PersonAvatar'
import { useApi } from '../../../hooks/useApi'
import { useToast } from '../../../hooks/useToast'
import { api, ApiError } from '../../../lib/api'
import { formatDate } from '../../../lib/format'
import { shortName } from '../../portal/feed/text'
import { AssetDialog, PasswordNote } from './AssetDialogs'
import { type AssetPerson, assetIcon, daysLeftText, type SharedAsset, type SharedAssets } from './assets'

type Dialog = { mode: 'new' } | { mode: 'edit' | 'backup' | 'renew' | 'archive'; asset: SharedAsset }

const Person = ({ person }: { person: AssetPerson }) => (
  <span className="flex items-center gap-2 font-bold">
    <PersonAvatar name={person.fullName} src={person.avatarUrl} size={28} />
    {shortName(person.fullName)}
  </span>
)
/** Tên cột đứng ngay trong ô, chỉ hiện trên điện thoại. */
const CellLabel = ({ children }: { children: string }) => <span className="mb-0.5 block text-[13px] font-bold text-muted md:hidden">{children}</span>

/** PAGE-MGT-MEM-11: đồ và tài khoản chung của CLB, ai đang giữ và ai thay được. */
export function SharedAssetsPage() {
  const toast = useToast()
  const { data, loading, error, reload } = useApi<SharedAssets>('/admin/shared-assets')
  const [onlyAlone, setOnlyAlone] = useState(false)
  const [dialog, setDialog] = useState<Dialog>()
  const items = data?.items ?? []
  const alone = items.filter((asset) => !asset.backup)
  const shown = onlyAlone ? alone : items

  const close = () => setDialog(undefined)
  const dialogProps = {
    people: data?.people ?? [],
    onClose: close,
    onDone: (message: string) => {
      close()
      reload()
      toast(message)
    },
    onReload: () => {
      close()
      reload()
    },
  }

  async function archive(asset: SharedAsset) {
    const saved = await api<SharedAsset>(`/admin/shared-assets/${asset.id}`, { method: 'PATCH', body: { archived: true, updatedAt: asset.updatedAt } })
    reload()
    toast(`Đã bỏ “${asset.name}” khỏi danh sách`, {
      label: 'Hoàn tác',
      onClick: () =>
        void api(`/admin/shared-assets/${asset.id}`, { method: 'PATCH', body: { archived: false, updatedAt: saved.updatedAt } }).then(reload, (caught: unknown) =>
          toast(caught instanceof ApiError ? caught.message : 'Tụi mình chưa đưa lại được. Bạn thử thêm lại món này nhé.')),
    })
  }

  return (
    <main>
      <h1 className="sr-only">Đồ dùng chung</h1>
      <ListHead
        tabs={
          <div className="flex flex-wrap gap-2">
            <button type="button" aria-pressed={!onlyAlone} className={pillClass(!onlyAlone)} onClick={() => setOnlyAlone(false)}>
              Tất cả {data && items.length}
            </button>
            <button type="button" aria-pressed={onlyAlone} className={pillClass(onlyAlone)} onClick={() => setOnlyAlone(true)}>
              Chưa có người thay {data && alone.length}
            </button>
          </div>
        }
        action={
          <Button disabled={!data} onClick={() => setDialog({ mode: 'new' })}>
            <Icon name="add" className="text-[20px]" />
            Thêm đồ chung
          </Button>
        }
      />
      <AsyncState
        loading={loading}
        error={error}
        empty={!!data && shown.length === 0}
        emptyText={items.length > 0 ? 'Món nào cũng có người thay rồi' : 'Chưa có đồ chung nào'}
        emptyNote={items.length > 0 ? 'Tuyệt quá, khi ai đó bận thì vẫn có người vào thay được ngay.' : 'Bạn thêm fanpage, máy chủ hay Google Drive của CLB để ai cũng biết hỏi ai nhé.'}
        onRetry={reload}
      >
        <AdminPanel>
          <table className="admin-table asset-table">
            <thead>
              <tr>
                <th>Đồ chung</th>
                <th className="md:w-[18%]">Người giữ</th>
                <th className="md:w-[23%]">Dự phòng</th>
                <th className="md:w-[16%]">Hết hạn</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((asset) => {
                const red = !asset.backup || asset.expiring
                return (
                  <tr key={asset.id} className={red ? 'asset-red' : ''}>
                    <td>
                      <div className="flex items-center gap-3">
                        <span className={`grid h-10 w-10 shrink-0 place-items-center rounded-[9px] ${red ? 'bg-paper text-apc-red' : 'bg-soft text-apc-blue'}`}>
                          <Icon name={assetIcon(asset.name)} className="text-[22px]" />
                        </span>
                        <div className="min-w-0 leading-snug">
                          <button type="button" className="tap inline-flex min-h-6 text-left text-[16px] font-extrabold underline decoration-[#9fb0c6] underline-offset-4 [overflow-wrap:anywhere] hover:text-apc-blue" onClick={() => setDialog({ mode: 'edit', asset })}>
                            {asset.name}
                          </button>
                          {asset.purpose && <p className="text-[14.5px] text-muted [overflow-wrap:anywhere]">{asset.purpose}</p>}
                        </div>
                      </div>
                    </td>
                    <td>
                      <CellLabel>Người giữ</CellLabel>
                      {asset.holder ? <Person person={asset.holder} /> : <b className="text-apc-red-deep">Chưa có</b>}
                    </td>
                    <td>
                      <CellLabel>Dự phòng</CellLabel>
                      {asset.backup ? (
                        <Person person={asset.backup} />
                      ) : (
                        <span className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                          <Button variant="blue" onClick={() => setDialog({ mode: 'backup', asset })}>
                            <Icon name="person_add" className="text-[20px]" />
                            Chọn người<span className="sr-only"> dự phòng cho {asset.name}</span>
                          </Button>
                          <b className="text-[14.5px] text-apc-red-deep">Chưa có</b>
                        </span>
                      )}
                    </td>
                    <td>
                      <CellLabel>Hết hạn</CellLabel>
                      {asset.expiresOn === null ? (
                        <span className="text-muted">Không hết hạn</span>
                      ) : (
                        <span className={`font-bold ${asset.expiring ? 'text-apc-red-deep' : ''}`}>
                          {formatDate(asset.expiresOn)}
                          {asset.expiring && <span className="block">{daysLeftText(asset.daysLeft!)}</span>}
                        </span>
                      )}
                      {asset.expiring && (
                        <Button variant="outline" className="mt-1" onClick={() => setDialog({ mode: 'renew', asset })}>
                          <Icon name="event_available" className="text-[20px]" />
                          Đã gia hạn<span className="sr-only"> {asset.name}</span>
                        </Button>
                      )}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </AdminPanel>
        <div className="mt-3 px-1">
          <PasswordNote />
        </div>
      </AsyncState>
      {dialog?.mode === 'new' && <AssetDialog {...dialogProps} mode="new" />}
      {dialog && dialog.mode !== 'new' && dialog.mode !== 'archive' && (
        <AssetDialog {...dialogProps} key={dialog.asset.id} mode={dialog.mode} asset={dialog.asset} {...(dialog.mode === 'edit' && { onArchive: () => setDialog({ mode: 'archive', asset: dialog.asset }) })} />
      )}
      {dialog?.mode === 'archive' && (
        <ConfirmDialog
          open
          title={`Bỏ “${dialog.asset.name}” khỏi danh sách?`}
          description="Món này sẽ không còn trong danh sách và khi bàn giao. Khi cần, bạn thêm lại đúng tên này là được."
          confirmLabel="Bỏ khỏi danh sách"
          reason="none"
          onConfirm={() => archive(dialog.asset)}
          onClose={close}
          onReload={reload}
        />
      )}
    </main>
  )
}
