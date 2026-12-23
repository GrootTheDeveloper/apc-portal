import { useNavigate, useSearchParams } from 'react-router-dom'

import { ModalTitle } from '../../../../components/AdminModal'
import { useToast } from '../../../../hooks/useToast'
import { ContactForm } from './ContactForm'
import { GROUPS } from './contactText'

export function ContactNewPage() {
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const toast = useToast()
  const info = GROUPS.find(({ key }) => key === params.get('group')) ?? GROUPS[2]!
  return (
    <main>
      <ModalTitle note="Dùng chung cho cựu thành viên, khách quen, diễn giả và đối tác.">{info.add}</ModalTitle>
      <ContactForm
        group={info.group}
        onSaved={(id) => {
          toast('Đã thêm vào danh sách')
          navigate(`/admin/members/contacts/${id}`, { replace: true })
        }}
      />
    </main>
  )
}
