export interface VoiceTemplate {
  id: string;
  template: string; // contains {{song}} and {{user}} placeholders
}

export const VOICE_TEMPLATES: VoiceTemplate[] = [
  {
    id: "vt-01",
    template:
      "Dạ thưa bà con cô bác! MC xin được giới thiệu bài {{song}}, do chính tay đại ca {{user}} chọn. Nếu hay thì vỗ tay, còn dở thì... cũng vỗ tay luôn đi!",
  },
  {
    id: "vt-02",
    template:
      "Ối giời ơi! {{user}} lại chọn bài {{song}} rồi bà con ơi! Nghe đi rồi biết, đỉnh hay điên thì tự đánh giá nha!",
  },
  {
    id: "vt-03",
    template:
      "Một tràng pháo tay cho {{user}} đi nào! Bài tiếp theo là {{song}}. Ai không thích thì nhắm mắt lại nghe, sẽ thấy hay hơn!",
  },
  {
    id: "vt-04",
    template:
      "Xin chào xin chào! DJ {{user}} vừa drop bài {{song}}! Chuẩn bị tinh thần đi, bài này nghe xong là nghiện đó!",
  },
  {
    id: "vt-05",
    template:
      "Á á á! {{user}} vừa bỏ bom bài {{song}} vào playlist! Chạy đi đâu không kịp rồi, nghe thôi bà con!",
  },
  {
    id: "vt-06",
    template:
      "Ê ê ê! Chú ý chú ý! {{user}} đã tài trợ bài {{song}} cho chương trình hôm nay. MC cảm ơn, cảm ơn rất nhiều!",
  },
  {
    id: "vt-07",
    template:
      "Tin nóng tin nóng! {{user}} vừa chọn {{song}}! MC nghe qua thấy phê lắm luôn á! Bà con cùng thưởng thức nha!",
  },
  {
    id: "vt-08",
    template:
      "Hú hú! Bài kế tiếp là {{song}} từ ông hoàng nhạc số {{user}}! Ai chưa bật loa thì bật lên ngay, MC không chịu trách nhiệm nếu bạn bỏ lỡ nha!",
  },
  {
    id: "vt-09",
    template:
      "Quý vị ơi, quý vị ơi! {{user}} vừa gửi tặng cả phòng bài {{song}}! Nghe xong mà không lắc lư thì MC xin nghỉ việc luôn!",
  },
  {
    id: "vt-10",
    template:
      "Wô wô wô! Siêu phẩm {{song}} đã hạ cánh! Cảm ơn phi công {{user}} đã đưa bài này đến với chúng ta! Bay lên thôi nào!",
  },
];

export function renderTemplate(template: VoiceTemplate, song: string, user: string): string {
  return template.template.replaceAll("{{song}}", song).replaceAll("{{user}}", user);
}
