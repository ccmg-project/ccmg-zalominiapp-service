import { Inject, Injectable } from '@nestjs/common';
import { type IStorageService, STORAGE_SERVICE } from '../../common/storage/storage.interface';
import { GeneratePdfDto } from '../dto/registration-form-data.dto';
import puppeteer from 'puppeteer';

@Injectable()
export class RegistrationService {
  constructor(@Inject(STORAGE_SERVICE) private readonly storageService: IStorageService) {}

  // --- Cơ chế Queue (Semaphore) chống tràn RAM ---
  private activePdfJobs = 0;
  private readonly MAX_CONCURRENT_JOBS = 3; // Chỉ cho phép tối đa 3 tiến trình Chrome chạy cùng lúc
  private pdfQueue: Array<() => void> = [];

  private async acquireLock(): Promise<void> {
    if (this.activePdfJobs < this.MAX_CONCURRENT_JOBS) {
      this.activePdfJobs++;
      return Promise.resolve();
    }
    return new Promise((resolve) => this.pdfQueue.push(resolve));
  }

  private releaseLock(): void {
    this.activePdfJobs--;
    if (this.pdfQueue.length > 0) {
      this.activePdfJobs++;
      const next = this.pdfQueue.shift();
      if (next) next();
    }
  }
  // ----------------------------------------------

  /**
   * Tạo file PDF từ dữ liệu phiếu đăng ký và upload lên S3
   * Trả về URL public để client tải về
   */
  async generateAndUploadPdf(data: GeneratePdfDto): Promise<string> {
    // Xin cấp quyền chạy (nếu đang full 3 slot thì sẽ tạm dừng chờ ở đây)
    await this.acquireLock();
    
    try {
      // Tiến hành chạy logic nặng
      const html = this.renderHtmlTemplate(data);
      const pdfBuffer = await this.convertHtmlToPdf(html);
      const fileName = `registrations/registration_${data.fullName.replace(/\s+/g, '_')}_${Date.now()}.pdf`;
      
      // Bắt buộc phải có await ở đây để finally chờ upload xong
      return await this.storageService.uploadFile(pdfBuffer, fileName, 'application/pdf');
    } finally {
      // Xong việc (hoặc có lỗi văng ra) thì nhả slot cho người tiếp theo
      this.releaseLock();
    }
  }

  /**
   * Chuyển đổi chuỗi HTML sang PDF Buffer bằng Puppeteer
   */
  private async convertHtmlToPdf(html: string): Promise<Buffer> {
    const browser = await puppeteer.launch({
      headless: true,
      executablePath: process.env.PUPPETEER_EXECUTABLE_PATH || undefined,
      args: [
        '--no-sandbox', 
        '--disable-setuid-sandbox',
        '--font-render-hinting=none',   // Vô hiệu hóa hinting tự động lỗi trên Linux để chống gai chữ
        '--enable-font-antialiasing',   // Bật tính năng làm mượt chữ
      ],
    });

    try {
      const page = await browser.newPage();
      
      // Giả lập màn hình mật độ điểm ảnh cao (DPI x2 - Retina) để tăng chất lượng nét vẽ viền chấm
      await page.setViewport({ 
        width: 1200, 
        height: 1600, 
        deviceScaleFactor: 2 
      });

      await page.setContent(html, { waitUntil: 'networkidle0' });
      const pdfBuffer = await page.pdf({
        format: 'A4',
        printBackground: true,
        margin: { top: '20mm', bottom: '20mm', left: '20mm', right: '20mm' },
      });
      return Buffer.from(pdfBuffer);
    } finally {
      await browser.close();
    }
  }

  /**
   * Render template HTML theo mẫu Phụ lục XXI - Nghị định 96/2024/NĐ-CP
   */
  private renderHtmlTemplate(data: GeneratePdfDto): string {
    return `
      <!DOCTYPE html>
      <html>
      <head>
        <meta charset="utf-8">
        <style>
          @page {
            size: A4;
            margin: 15mm 20mm 15mm 20mm;
          }
          * { box-sizing: border-box; margin: 0; padding: 0; }
          body {
            font-family: "Times New Roman", Times, serif;
            font-size: 13pt;
            line-height: 1.5;
            color: black;
          }

          /* === HEADER PHỤ LỤC === */
          .appendix-header { text-align: center; font-weight: bold; margin-bottom: 15px; }
          .appendix-header .sub { font-weight: normal; font-style: italic; font-size: 12pt; }

          /* === QUỐC HIỆU + ẢNH === */
          .header-row { display: table; width: 100%; margin-bottom: 10px; }
          .photo-cell { display: table-cell; width: 120px; vertical-align: top; }
          .photo-box {
            width: 100px; height: 130px;
            border: 1px solid black;
            text-align: center;
            font-size: 11pt;
            padding-top: 55px;
          }
          .motto-cell { display: table-cell; vertical-align: top; text-align: center; padding-left: 10px; }
          .motto-cell .title-vn { font-weight: bold; font-size: 13pt; }
          .motto-cell .motto { font-weight: bold; font-size: 13pt; }
          .motto-cell .motto-line { width: 160px; border-bottom: 1.5px solid black; margin: 4px auto 6px auto; }
          .motto-cell .date { font-style: italic; font-size: 13pt; margin-top: 5px; }

          /* === TIÊU ĐỀ ĐƠN === */
          .main-title {
            font-weight: bold;
            font-size: 14pt;
            text-align: center;
            margin: 20px 0 15px 0;
            line-height: 1.3;
          }

          /* === KÍNH GỬI === */
          .kinh-gui { text-align: center; font-size: 13pt; margin-bottom: 15px; }
          .kinh-gui .label { font-style: normal; margin-right: 5px; }
          .kinh-gui .dots { display: inline-block; border-bottom: 1.5px dotted black; min-width: 300px; text-align: left; padding: 0 10px; font-style: normal; }

          /* === CÁC MỤC THÔNG TIN === */
          .info-block { margin-bottom: 10px; }
          .info-row { display: table; width: 100%; }
          .info-label { display: table-cell; white-space: nowrap; padding-right: 5px; vertical-align: bottom; }
          .info-value {
            display: table-cell;
            width: 100%;
            border-bottom: 1.5px dotted black;
            vertical-align: bottom;
            padding-bottom: 2px;
          }
          
          /* Cho phần 5 có 2 hàng (cấp ngày... tại...) */
          .info-sub { margin-top: 10px; }
          .info-sub-row { display: table; width: 100%; }
          .info-sub-cell { display: table-cell; }
          .info-sub-cell + .info-sub-cell { padding-left: 15px; }

          /* === MỤC 8 ĐẶC BIỆT === */
          .edu-note { padding-left: 10px; font-size: 13pt; margin: 5px 0; }
          .edu-value { border-bottom: 1.5px dotted black; min-height: 22px; width: 100%; margin-top: 5px; }

          /* === CAM KẾT === */
          .declaration { margin-top: 20px; font-size: 13pt; }

          /* === CHỮ KÝ === */
          .signature-section { text-align: right; margin-top: 15px; padding-right: 40px; }
          .signature-box { display: inline-block; text-align: center; min-width: 200px; }
          .signature-box .sig-title { font-weight: bold; font-size: 13pt; }
          .signature-box .sig-note { font-style: italic; font-size: 12pt; }
          .sig-space { height: 50px; }
          
        </style>
      </head>
      <body>

        <!-- PHỤ LỤC XXI HEADER -->
        <div class="appendix-header">
          <div>PHỤ LỤC XXI</div>
          <div style="margin-top: 5px;">MẪU ĐƠN ĐĂNG KÝ DỰ THI SÁT HẠCH CẤP CHỨNG CHỈ HÀNH NGHỀ MÔI</div>
          <div>GIỚI BẤT ĐỘNG SẢN</div>
          <div class="sub">(Kèm theo Nghị định số 96/2024/NĐ-CP ngày 24 tháng 7 năm 2024 của Chính phủ)</div>
        </div>

        <!-- QUỐC HIỆU + ẢNH -->
        <div class="header-row">
          <div class="photo-cell">
            <div class="photo-box">(Ảnh 4x6)</div>
          </div>
          <div class="motto-cell">
            <div class="title-vn">CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM</div>
            <div class="motto">Độc lập - Tự do - Hạnh phúc</div>
            <div class="motto-line"></div>
            <div class="date">Ngày ${data.day ? data.day : '...'} tháng ${data.month ? data.month : '...'} năm ${data.year ? data.year : '...'}</div>
          </div>
        </div>

        <!-- TIÊU ĐỀ ĐƠN -->
        <div class="main-title">
          ĐĂNG KÝ DỰ THI SÁT HẠCH CẤP CHỨNG CHỈ HÀNH NGHỀ MÔI GIỚI<br>BẤT ĐỘNG SẢN
        </div>

        <!-- KÍNH GỬI -->
        <div class="kinh-gui">
          <span class="label">Kính gửi:</span><span class="dots">${data.sendTo || ''}</span>
        </div>

        <!-- CÁC MỤC THÔNG TIN -->
        <div class="info-block">
          <div class="info-row">
            <span class="info-label">1. Họ và tên:</span>
            <span class="info-value">${data.fullName}</span>
          </div>
        </div>
        <div class="info-block">
          <div class="info-row">
            <span class="info-label">2. Ngày, tháng, năm sinh:</span>
            <span class="info-value">${data.dateOfBirth}</span>
          </div>
        </div>
        <div class="info-block">
          <div class="info-row">
            <span class="info-label">3. Nơi sinh:</span>
            <span class="info-value">${data.placeOfBirth}</span>
          </div>
        </div>
        <div class="info-block">
          <div class="info-row">
            <span class="info-label">4. Quốc tịch:</span>
            <span class="info-value">${data.nationality}</span>
          </div>
        </div>
        <div class="info-block">
          <div style="margin-bottom: 5px;">
            5. CMND/CCCD/Thẻ căn cước theo quy định pháp luật về căn cước hoặc hộ chiếu
          </div>
          <div class="info-sub-row" style="margin-bottom: 5px;">
            <div class="info-sub-cell" style="width: 45%; padding-left: 0;">
              <div class="info-row">
                <span class="info-label">số:</span>
                <span class="info-value">${data.identity.number}</span>
              </div>
            </div>
            <div class="info-sub-cell" style="width: 55%;">
              <div class="info-row">
                <span class="info-label">cấp ngày:</span>
                <span class="info-value">${data.identity.issuedDate}</span>
              </div>
            </div>
          </div>
          <div class="info-row">
            <span class="info-label">tại:</span>
            <span class="info-value">${data.identity.issuedPlace}</span>
          </div>
        </div>
        <div class="info-block">
          <div class="info-row">
            <span class="info-label">6. Địa chỉ thường trú:</span>
            <span class="info-value">${data.permanentAddress}</span>
          </div>
        </div>
        <div class="info-block">
          <div class="info-row">
            <span class="info-label">7. Điện thoại liên hệ:</span>
            <span class="info-value">${data.phoneNumber}</span>
          </div>
        </div>
        <div class="info-block">
          <div>8. Trình độ chuyên môn:</div>
          <div class="edu-note">- Văn bằng, chứng chỉ đã được cấp; (tốt nghiệp trung học phổ thông trở lên)</div>
          <div class="edu-value">${data.education.description || ''}</div>
        </div>

        <!-- CAM KẾT -->
        <div class="declaration">
          Tôi xin đăng ký dự thi sát hạch để được cấp chứng chỉ hành nghề môi giới bất động sản.
        </div>

        <!-- CHỮ KÝ -->
        <div class="signature-section">
          <div class="signature-box">
            <div class="sig-title">Người làm đơn</div>
            <div class="sig-note">(Ký và ghi rõ họ tên)</div>
            <div class="sig-space"></div>
            <div class="sig-name">${data.signatureName}</div>
          </div>
        </div>

      </body>
      </html>
    `;
  }
}
