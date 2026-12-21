-- Báo giá gửi khách lập từ dự toán: thông số trình bày, mức giá (chỉ thêm cột)
ALTER TABLE "Estimate" ADD COLUMN "quoteDoc" JSONB;
