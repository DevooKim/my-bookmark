import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { getPushStatus } from "../../../lib/api-client";

// 알림이 꺼진 채로 리마인더만 저장해 두고 기다리는 일을 막는다.
export function PushOffNotice() {
  const statusQuery = useQuery({
    queryKey: ["pushStatus"],
    queryFn: getPushStatus,
  });
  if (statusQuery.data?.enabled !== false) {
    return null;
  }
  return (
    <p className="notice">
      알림이 꺼져 있어 시간이 되어도 알려 드릴 수 없어요.{" "}
      <Link className="notice-link" to="/settings">
        설정에서 켜기
      </Link>
    </p>
  );
}
