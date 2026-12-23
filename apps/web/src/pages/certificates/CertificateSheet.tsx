import type { CSSProperties } from 'react'

import { formatCode, formatDate } from '../../lib/format'
import { eventWhen, monthYear, type PaperData, periodRange, praisePeriod, studentLine } from './paper'
import './paper.css'

/** Tờ giấy xác nhận khổ A4 ngang: tham gia một buổi, thời gian và vai trò ở CLB, hoặc giấy khen của học kỳ. */
export function CertificateSheet({ paper }: { paper: PaperData }) {
  const { event, tenure, praise } = paper
  const line = studentLine(paper)
  return (
    <div className="paper-frame print-sheet landscape">
      <article className={`paper ${tenure ? 'tenure' : ''}`}>
        <div className="paper-stripes" aria-hidden>
          <span />
          <span />
          <span />
        </div>
        <div className="paper-body">
          <div className="paper-club">
            <span className="mark-stack">
              {['red', 'gold', 'blue'].map((color) => (
                <img key={color} src={`/assets/home/mark/mark-${color}.png`} alt="" />
              ))}
            </span>
            <p>
              <b>CLB Lập trình Ứng dụng APC</b>
              Giấy do CLB cấp, không phải văn bản của nhà trường
            </p>
          </div>
          <h2 className="paper-title">{praise ? 'Giấy khen' : tenure ? 'Xác nhận thời gian và vai trò' : 'Xác nhận tham gia'}</h2>
          {!tenure && <p className="paper-to">Trao cho</p>}
          <p className="paper-name">{paper.recipientName}</p>
          {line && <p className="paper-id">{line}</p>}
          {event && (
            <>
              <p className={`paper-text ${event.eventTitle.length > 90 ? 'long' : ''}`}>
                đã tham gia {paper.kind === 'ATTENDANCE' && 'buổi '}
                <b>{event.eventTitle}</b> {eventWhen(event)}.
              </p>
              {paper.roleLabel && (
                <p className="paper-role">
                  Vai trò: <b>{paper.roleLabel}</b>
                </p>
              )}
            </>
          )}
          {praise && (
            <>
              <p className="paper-text">
                đã đóng góp tích cực cho CLB trong <b>{praisePeriod(praise)}</b>.
              </p>
              <p className="paper-role [overflow-wrap:anywhere] max-w-[60%]">
                Thành tích: <b>{praise.reason}</b>
              </p>
            </>
          )}
          {tenure && (
            <>
              <p className="paper-text !max-w-none">
                {tenure.leftAt ? `từng là thành viên CLB từ tháng ${monthYear(tenure.joinedAt)} tới tháng ${monthYear(tenure.leftAt)}` : `là thành viên CLB từ tháng ${monthYear(tenure.joinedAt)} tới nay`}, ngày cấp{' '}
                {formatDate(paper.issuedAt)}.
              </p>
              {/* Nhiều giai đoạn thì dòng thấp lại để vẫn nằm trên một tờ. */}
              <table className="paper-periods" style={{ '--row': Math.min(44, 230 / tenure.periods.length) } as CSSProperties}>
                <tbody>
                  {tenure.periods.map((period) => (
                    <tr key={period.from}>
                      <th scope="row">{periodRange(period)}</th>
                      <td>{period.role}</td>
                      {/* 0 thường là các năm trước khi có Portal, chưa ai ghi điểm danh: để trống, đừng ghi "0 buổi". */}
                      <td>{period.events > 0 && `${period.events} buổi`}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </>
          )}
        </div>
        {!tenure && <img className="paper-friends" src="/assets/mascot/nhom_chung.webp" alt="" />}
        <div className="paper-foot">
          <img src={`data:image/svg+xml;utf8,${encodeURIComponent(paper.qrSvg)}`} alt="Mã QR để kiểm tra giấy" />
          <p className="paper-check">
            <b>Mã kiểm tra: {formatCode(paper.code)}</b>
            Quét để kiểm tra trên web APC
          </p>
          <p className="paper-stamp">
            Chỗ
            <br />
            đóng dấu
          </p>
          <p className="paper-sign">
            <b>TM. Ban Chủ nhiệm</b>
            Ký tên
            <b>{paper.signerName}</b>
          </p>
        </div>
      </article>
    </div>
  )
}
