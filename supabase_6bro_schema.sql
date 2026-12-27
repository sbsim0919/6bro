-- ============================================================================
-- 6bro (26년 남자반 제자훈련 친목 앱) 통합 DB & Storage 보안 스키마 (RLS)
-- ============================================================================

-- 1. 앱 설정 테이블 (초대코드 보관 - 직접 조회/수정 완전 차단, RPC로만 검증)
CREATE TABLE IF NOT EXISTS public.app_settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO public.app_settings (key, value)
VALUES ('invite_code', '6BRO26')
ON CONFLICT (key) DO NOTHING;

-- 2. 6bro 멤버 테이블 (단일 공동체)
CREATE TABLE IF NOT EXISTS public.group_members (
  user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  display_name TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'member' CHECK (role IN ('leader', 'member')),
  avatar_color TEXT NOT NULL DEFAULT '#1B2A4A',
  joined_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. 개인 묵상 기록 (본인만 상세 열람/수정/삭제)
CREATE TABLE IF NOT EXISTS public.qt_records (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  qt_date DATE NOT NULL,
  verse_text TEXT NOT NULL DEFAULT '',
  reflection_text TEXT NOT NULL DEFAULT '',
  prayer_text TEXT NOT NULL DEFAULT '',
  copy_done BOOLEAN NOT NULL DEFAULT FALSE,
  blanks_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  is_completed BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT qt_records_user_date_unique UNIQUE (user_id, qt_date)
);

CREATE INDEX IF NOT EXISTS idx_qt_records_user_date
  ON public.qt_records (user_id, qt_date DESC);

-- 4. 공동 달력용 일별 묵상 완료 체크 로그 (개인 메모 본문 미포함)
CREATE TABLE IF NOT EXISTS public.qt_daily_checkins (
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  qt_date DATE NOT NULL,
  display_name TEXT NOT NULL,
  completed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, qt_date)
);

CREATE INDEX IF NOT EXISTS idx_qt_daily_checkins_date
  ON public.qt_daily_checkins (qt_date);

-- 5. 은혜 나눔 피드 (자유 은혜 글 + 한구절 묵상 공유 + 사진/동영상/유튜브)
CREATE TABLE IF NOT EXISTS public.grace_posts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  author_name TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'grace'
    CHECK (category IN ('qt', 'grace', 'thanks', 'apply', 'discipleship', 'worship')),
  mood TEXT NOT NULL DEFAULT '',
  qt_date DATE,
  verse_ref TEXT NOT NULL DEFAULT '',
  verse_text TEXT NOT NULL DEFAULT '',
  content TEXT NOT NULL,
  media_items JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_grace_posts_qt_unique
  ON public.grace_posts (user_id, qt_date)
  WHERE category = 'qt' AND qt_date IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_grace_posts_created_at
  ON public.grace_posts (created_at DESC);

CREATE INDEX IF NOT EXISTS idx_grace_posts_qt_date
  ON public.grace_posts (qt_date)
  WHERE qt_date IS NOT NULL;

-- 6. 은혜 나눔 3종 리액션 (amen / grace / inspired)
CREATE TABLE IF NOT EXISTS public.grace_reactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  post_id UUID NOT NULL REFERENCES public.grace_posts(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  user_name TEXT NOT NULL,
  reaction_type TEXT NOT NULL CHECK (reaction_type IN ('amen', 'grace', 'inspired')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT grace_reactions_unique UNIQUE (post_id, user_id, reaction_type)
);

CREATE INDEX IF NOT EXISTS idx_grace_reactions_post
  ON public.grace_reactions (post_id);

-- 7. 은혜 나눔 댓글
CREATE TABLE IF NOT EXISTS public.grace_comments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  post_id UUID NOT NULL REFERENCES public.grace_posts(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  author_name TEXT NOT NULL,
  content TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_grace_comments_post
  ON public.grace_comments (post_id, created_at ASC);

-- 8. 기도나눔 (기도중/응답됨 상태 + 응답 간증 + 긴급 배지)
CREATE TABLE IF NOT EXISTS public.prayer_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  author_name TEXT NOT NULL,
  content TEXT NOT NULL,
  is_urgent BOOLEAN NOT NULL DEFAULT FALSE,
  status TEXT NOT NULL DEFAULT 'praying' CHECK (status IN ('praying', 'answered')),
  answer_note TEXT NOT NULL DEFAULT '',
  answered_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_prayer_requests_status_created
  ON public.prayer_requests (status, is_urgent DESC, created_at DESC);

-- 9. 함께 기도해요 반응
CREATE TABLE IF NOT EXISTS public.prayer_reactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  prayer_id UUID NOT NULL REFERENCES public.prayer_requests(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  user_name TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT prayer_reactions_unique UNIQUE (prayer_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_prayer_reactions_prayer
  ON public.prayer_reactions (prayer_id);

-- 10. 기도나눔 댓글
CREATE TABLE IF NOT EXISTS public.prayer_comments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  prayer_id UUID NOT NULL REFERENCES public.prayer_requests(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  author_name TEXT NOT NULL,
  content TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_prayer_comments_prayer
  ON public.prayer_comments (prayer_id, created_at ASC);

-- 11. 우리의 노트 — 공지·안내사항 (누구나 등록 가능, 상단 고정 지원)
CREATE TABLE IF NOT EXISTS public.group_notices (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  author_name TEXT NOT NULL,
  title TEXT NOT NULL,
  content TEXT NOT NULL,
  event_date DATE,
  is_pinned BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_group_notices_pinned_created
  ON public.group_notices (is_pinned DESC, created_at DESC);

-- 12. 우리의 노트 — 우리 사진첩 (사진/동영상/유튜브 링크)
CREATE TABLE IF NOT EXISTS public.album_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  author_name TEXT NOT NULL,
  title TEXT NOT NULL DEFAULT '',
  caption TEXT NOT NULL DEFAULT '',
  album_tag TEXT NOT NULL DEFAULT '모임',
  taken_date DATE NOT NULL DEFAULT CURRENT_DATE,
  media_items JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_album_items_taken_created
  ON public.album_items (taken_date DESC, created_at DESC);

-- 13. 사진첩 댓글
CREATE TABLE IF NOT EXISTS public.album_comments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  album_id UUID NOT NULL REFERENCES public.album_items(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  author_name TEXT NOT NULL,
  content TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_album_comments_album
  ON public.album_comments (album_id, created_at ASC);

-- 14. 매일 한구절 묵상 알림 구독 (Web Push)
CREATE TABLE IF NOT EXISTS public.push_subscriptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  endpoint TEXT NOT NULL,
  p256dh TEXT NOT NULL,
  auth_key TEXT NOT NULL,
  reminder_time TEXT NOT NULL DEFAULT '07:00',
  timezone TEXT NOT NULL DEFAULT 'Asia/Seoul',
  is_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  last_sent_date DATE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT push_subscriptions_user_endpoint_unique UNIQUE (user_id, endpoint)
);

-- ============================================================================
-- 보안 함수 (SECURITY DEFINER + search_path 고정)
-- ============================================================================

CREATE OR REPLACE FUNCTION public.is_6bro_member()
RETURNS BOOLEAN
LANGUAGE SQL
SECURITY DEFINER
STABLE
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.group_members
    WHERE user_id = auth.uid()
  );
$$;

REVOKE ALL ON FUNCTION public.is_6bro_member() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_6bro_member() TO authenticated;

CREATE OR REPLACE FUNCTION public.verify_invite_code(p_code TEXT)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
STABLE
SET search_path = public
AS $$
DECLARE
  v_expected TEXT;
  v_input TEXT := upper(trim(COALESCE(p_code, '')));
BEGIN
  IF char_length(v_input) = 0 THEN
    RETURN FALSE;
  END IF;
  SELECT upper(trim(value)) INTO v_expected
  FROM public.app_settings
  WHERE key = 'invite_code'
  LIMIT 1;
  IF v_expected IS NULL THEN
    RETURN FALSE;
  END IF;
  RETURN v_input = v_expected;
END;
$$;

REVOKE ALL ON FUNCTION public.verify_invite_code(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.verify_invite_code(TEXT) TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.join_6bro_with_code(
  p_code TEXT,
  p_display_name TEXT
)
RETURNS public.group_members
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_existing public.group_members;
  v_name TEXT := COALESCE(NULLIF(trim(p_display_name), ''), '형제');
  v_member_count INT;
  v_role TEXT;
  v_palette TEXT[] := ARRAY['#1B2A4A', '#2C4A6E', '#8C672A', '#3B5E4C', '#5B3F6E', '#7A4A3A'];
  v_color TEXT;
  v_row public.group_members;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'AUTH_REQUIRED';
  END IF;

  IF NOT public.verify_invite_code(p_code) THEN
    RAISE EXCEPTION 'INVALID_INVITE_CODE';
  END IF;

  SELECT * INTO v_existing FROM public.group_members WHERE user_id = v_uid;
  IF FOUND THEN
    RETURN v_existing;
  END IF;

  SELECT COUNT(*) INTO v_member_count FROM public.group_members;
  v_role := CASE WHEN v_member_count = 0 THEN 'leader' ELSE 'member' END;
  v_color := v_palette[1 + (v_member_count % array_length(v_palette, 1))];

  INSERT INTO public.group_members (user_id, display_name, role, avatar_color)
  VALUES (v_uid, left(v_name, 30), v_role, v_color)
  ON CONFLICT (user_id) DO NOTHING
  RETURNING * INTO v_row;

  IF v_row.user_id IS NULL THEN
    SELECT * INTO v_row FROM public.group_members WHERE user_id = v_uid;
  END IF;

  RETURN v_row;
END;
$$;

REVOKE ALL ON FUNCTION public.join_6bro_with_code(TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.join_6bro_with_code(TEXT, TEXT) TO authenticated;

CREATE OR REPLACE FUNCTION public.update_my_display_name(p_display_name TEXT)
RETURNS public.group_members
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_name TEXT := left(trim(COALESCE(p_display_name, '')), 30);
  v_row public.group_members;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'AUTH_REQUIRED';
  END IF;
  IF char_length(v_name) < 1 THEN
    RAISE EXCEPTION 'INVALID_DISPLAY_NAME';
  END IF;

  UPDATE public.group_members
  SET display_name = v_name
  WHERE user_id = v_uid
  RETURNING * INTO v_row;

  IF v_row.user_id IS NULL THEN
    RAISE EXCEPTION 'NOT_A_MEMBER';
  END IF;

  UPDATE public.qt_daily_checkins
  SET display_name = v_name
  WHERE user_id = v_uid;

  UPDATE public.grace_posts SET author_name = v_name WHERE user_id = v_uid;
  UPDATE public.grace_reactions SET user_name = v_name WHERE user_id = v_uid;
  UPDATE public.grace_comments SET author_name = v_name WHERE user_id = v_uid;
  UPDATE public.prayer_requests SET author_name = v_name WHERE user_id = v_uid;
  UPDATE public.prayer_reactions SET user_name = v_name WHERE user_id = v_uid;
  UPDATE public.prayer_comments SET author_name = v_name WHERE user_id = v_uid;
  UPDATE public.group_notices SET author_name = v_name WHERE user_id = v_uid;
  UPDATE public.album_items SET author_name = v_name WHERE user_id = v_uid;
  UPDATE public.album_comments SET author_name = v_name WHERE user_id = v_uid;

  RETURN v_row;
END;
$$;

REVOKE ALL ON FUNCTION public.update_my_display_name(TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.update_my_display_name(TEXT) TO authenticated;

-- ============================================================================
-- 권한(GRANT) 및 Row Level Security (RLS) 전체 활성화
-- ============================================================================

GRANT USAGE ON SCHEMA public TO anon, authenticated;
REVOKE ALL ON TABLE public.app_settings FROM PUBLIC, anon, authenticated;

GRANT SELECT ON TABLE public.group_members TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE
  public.qt_records,
  public.qt_daily_checkins,
  public.grace_posts,
  public.grace_reactions,
  public.grace_comments,
  public.prayer_requests,
  public.prayer_reactions,
  public.prayer_comments,
  public.group_notices,
  public.album_items,
  public.album_comments,
  public.push_subscriptions
TO authenticated;

ALTER TABLE public.app_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.group_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.qt_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.qt_daily_checkins ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.grace_posts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.grace_reactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.grace_comments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.prayer_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.prayer_reactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.prayer_comments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.group_notices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.album_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.album_comments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.push_subscriptions ENABLE ROW LEVEL SECURITY;

-- group_members (직접 INSERT/UPDATE 차단 -> RPC로만 가입·이름 수정 가능, 권한 상승 원천 차단)
CREATE POLICY "group_members_select_member"
  ON public.group_members FOR SELECT TO authenticated
  USING (public.is_6bro_member());

-- qt_records (본인 전용)
CREATE POLICY "qt_records_select_own"
  ON public.qt_records FOR SELECT TO authenticated
  USING (auth.uid() = user_id);
CREATE POLICY "qt_records_insert_own"
  ON public.qt_records FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = user_id);
CREATE POLICY "qt_records_update_own"
  ON public.qt_records FOR UPDATE TO authenticated
  USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE POLICY "qt_records_delete_own"
  ON public.qt_records FOR DELETE TO authenticated
  USING (auth.uid() = user_id);

-- push_subscriptions (본인 전용)
CREATE POLICY "push_subscriptions_select_own"
  ON public.push_subscriptions FOR SELECT TO authenticated
  USING (auth.uid() = user_id);
CREATE POLICY "push_subscriptions_insert_own"
  ON public.push_subscriptions FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = user_id);
CREATE POLICY "push_subscriptions_update_own"
  ON public.push_subscriptions FOR UPDATE TO authenticated
  USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE POLICY "push_subscriptions_delete_own"
  ON public.push_subscriptions FOR DELETE TO authenticated
  USING (auth.uid() = user_id);

-- qt_daily_checkins (멤버 전원 조회, 본인 체크만 추가/수정/삭제)
CREATE POLICY "qt_daily_checkins_select_member"
  ON public.qt_daily_checkins FOR SELECT TO authenticated
  USING (public.is_6bro_member());
CREATE POLICY "qt_daily_checkins_insert_own"
  ON public.qt_daily_checkins FOR INSERT TO authenticated
  WITH CHECK (public.is_6bro_member() AND auth.uid() = user_id);
CREATE POLICY "qt_daily_checkins_update_own"
  ON public.qt_daily_checkins FOR UPDATE TO authenticated
  USING (public.is_6bro_member() AND auth.uid() = user_id)
  WITH CHECK (public.is_6bro_member() AND auth.uid() = user_id);
CREATE POLICY "qt_daily_checkins_delete_own"
  ON public.qt_daily_checkins FOR DELETE TO authenticated
  USING (public.is_6bro_member() AND auth.uid() = user_id);

-- grace_posts
CREATE POLICY "grace_posts_select_member"
  ON public.grace_posts FOR SELECT TO authenticated
  USING (public.is_6bro_member());
CREATE POLICY "grace_posts_insert_own"
  ON public.grace_posts FOR INSERT TO authenticated
  WITH CHECK (public.is_6bro_member() AND auth.uid() = user_id);
CREATE POLICY "grace_posts_update_own"
  ON public.grace_posts FOR UPDATE TO authenticated
  USING (public.is_6bro_member() AND auth.uid() = user_id)
  WITH CHECK (public.is_6bro_member() AND auth.uid() = user_id);
CREATE POLICY "grace_posts_delete_own"
  ON public.grace_posts FOR DELETE TO authenticated
  USING (public.is_6bro_member() AND auth.uid() = user_id);

-- grace_reactions
CREATE POLICY "grace_reactions_select_member"
  ON public.grace_reactions FOR SELECT TO authenticated
  USING (public.is_6bro_member());
CREATE POLICY "grace_reactions_insert_own"
  ON public.grace_reactions FOR INSERT TO authenticated
  WITH CHECK (public.is_6bro_member() AND auth.uid() = user_id);
CREATE POLICY "grace_reactions_delete_own"
  ON public.grace_reactions FOR DELETE TO authenticated
  USING (public.is_6bro_member() AND auth.uid() = user_id);

-- grace_comments
CREATE POLICY "grace_comments_select_member"
  ON public.grace_comments FOR SELECT TO authenticated
  USING (public.is_6bro_member());
CREATE POLICY "grace_comments_insert_own"
  ON public.grace_comments FOR INSERT TO authenticated
  WITH CHECK (public.is_6bro_member() AND auth.uid() = user_id);
CREATE POLICY "grace_comments_delete_own"
  ON public.grace_comments FOR DELETE TO authenticated
  USING (public.is_6bro_member() AND auth.uid() = user_id);

-- prayer_requests
CREATE POLICY "prayer_requests_select_member"
  ON public.prayer_requests FOR SELECT TO authenticated
  USING (public.is_6bro_member());
CREATE POLICY "prayer_requests_insert_own"
  ON public.prayer_requests FOR INSERT TO authenticated
  WITH CHECK (public.is_6bro_member() AND auth.uid() = user_id);
CREATE POLICY "prayer_requests_update_own"
  ON public.prayer_requests FOR UPDATE TO authenticated
  USING (public.is_6bro_member() AND auth.uid() = user_id)
  WITH CHECK (public.is_6bro_member() AND auth.uid() = user_id);
CREATE POLICY "prayer_requests_delete_own"
  ON public.prayer_requests FOR DELETE TO authenticated
  USING (public.is_6bro_member() AND auth.uid() = user_id);

-- prayer_reactions
CREATE POLICY "prayer_reactions_select_member"
  ON public.prayer_reactions FOR SELECT TO authenticated
  USING (public.is_6bro_member());
CREATE POLICY "prayer_reactions_insert_own"
  ON public.prayer_reactions FOR INSERT TO authenticated
  WITH CHECK (public.is_6bro_member() AND auth.uid() = user_id);
CREATE POLICY "prayer_reactions_delete_own"
  ON public.prayer_reactions FOR DELETE TO authenticated
  USING (public.is_6bro_member() AND auth.uid() = user_id);

-- prayer_comments
CREATE POLICY "prayer_comments_select_member"
  ON public.prayer_comments FOR SELECT TO authenticated
  USING (public.is_6bro_member());
CREATE POLICY "prayer_comments_insert_own"
  ON public.prayer_comments FOR INSERT TO authenticated
  WITH CHECK (public.is_6bro_member() AND auth.uid() = user_id);
CREATE POLICY "prayer_comments_delete_own"
  ON public.prayer_comments FOR DELETE TO authenticated
  USING (public.is_6bro_member() AND auth.uid() = user_id);

-- group_notices (작성자 또는 리더가 수정/삭제, 멤버 누구나 작성 가능)
CREATE POLICY "group_notices_select_member"
  ON public.group_notices FOR SELECT TO authenticated
  USING (public.is_6bro_member());
CREATE POLICY "group_notices_insert_own"
  ON public.group_notices FOR INSERT TO authenticated
  WITH CHECK (public.is_6bro_member() AND auth.uid() = user_id);
CREATE POLICY "group_notices_update_author_or_leader"
  ON public.group_notices FOR UPDATE TO authenticated
  USING (
    public.is_6bro_member()
    AND (
      auth.uid() = user_id
      OR EXISTS (SELECT 1 FROM public.group_members gm WHERE gm.user_id = auth.uid() AND gm.role = 'leader')
    )
  )
  WITH CHECK (public.is_6bro_member());
CREATE POLICY "group_notices_delete_author_or_leader"
  ON public.group_notices FOR DELETE TO authenticated
  USING (
    public.is_6bro_member()
    AND (
      auth.uid() = user_id
      OR EXISTS (SELECT 1 FROM public.group_members gm WHERE gm.user_id = auth.uid() AND gm.role = 'leader')
    )
  );

-- album_items
CREATE POLICY "album_items_select_member"
  ON public.album_items FOR SELECT TO authenticated
  USING (public.is_6bro_member());
CREATE POLICY "album_items_insert_own"
  ON public.album_items FOR INSERT TO authenticated
  WITH CHECK (public.is_6bro_member() AND auth.uid() = user_id);
CREATE POLICY "album_items_update_own"
  ON public.album_items FOR UPDATE TO authenticated
  USING (public.is_6bro_member() AND auth.uid() = user_id)
  WITH CHECK (public.is_6bro_member() AND auth.uid() = user_id);
CREATE POLICY "album_items_delete_own"
  ON public.album_items FOR DELETE TO authenticated
  USING (public.is_6bro_member() AND auth.uid() = user_id);

-- album_comments
CREATE POLICY "album_comments_select_member"
  ON public.album_comments FOR SELECT TO authenticated
  USING (public.is_6bro_member());
CREATE POLICY "album_comments_insert_own"
  ON public.album_comments FOR INSERT TO authenticated
  WITH CHECK (public.is_6bro_member() AND auth.uid() = user_id);
CREATE POLICY "album_comments_delete_own"
  ON public.album_comments FOR DELETE TO authenticated
  USING (public.is_6bro_member() AND auth.uid() = user_id);

-- ============================================================================
-- Private Storage 버킷: sixbro-media (사진 자동 압축 + 40MB 이하 동영상)
-- ============================================================================

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'sixbro-media',
  'sixbro-media',
  false,
  47185920,
  ARRAY['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'video/mp4', 'video/quicktime', 'video/webm']
)
ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS "sixbro_media_select" ON storage.objects;
DROP POLICY IF EXISTS "sixbro_media_insert" ON storage.objects;
DROP POLICY IF EXISTS "sixbro_media_delete" ON storage.objects;

CREATE POLICY "sixbro_media_select"
  ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'sixbro-media' AND public.is_6bro_member());

CREATE POLICY "sixbro_media_insert"
  ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'sixbro-media'
    AND public.is_6bro_member()
    AND (storage.foldername(name))[2] = auth.uid()::text
  );

CREATE POLICY "sixbro_media_delete"
  ON storage.objects FOR DELETE TO authenticated
  USING (
    bucket_id = 'sixbro-media'
    AND public.is_6bro_member()
    AND (storage.foldername(name))[2] = auth.uid()::text
  );

-- ============================================================================
-- 형제별 고정 기도제목 테이블 (pinned_prayers / pinned_prayer_reactions)
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.pinned_prayers (
  user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  author_name TEXT NOT NULL,
  content TEXT NOT NULL DEFAULT '',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.pinned_prayer_reactions (
  target_user_id UUID NOT NULL REFERENCES public.pinned_prayers(user_id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  user_name TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (target_user_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_pinned_prayer_reactions_target
  ON public.pinned_prayer_reactions (target_user_id);

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE
  public.pinned_prayers,
  public.pinned_prayer_reactions
TO authenticated;

ALTER TABLE public.pinned_prayers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pinned_prayer_reactions ENABLE ROW LEVEL SECURITY;

CREATE POLICY "pinned_prayers_select_member" ON public.pinned_prayers FOR SELECT TO authenticated
  USING (public.is_6bro_member());
CREATE POLICY "pinned_prayers_insert_own" ON public.pinned_prayers FOR INSERT TO authenticated
  WITH CHECK (public.is_6bro_member() AND auth.uid() = user_id);
CREATE POLICY "pinned_prayers_update_own" ON public.pinned_prayers FOR UPDATE TO authenticated
  USING (public.is_6bro_member() AND auth.uid() = user_id)
  WITH CHECK (public.is_6bro_member() AND auth.uid() = user_id);
CREATE POLICY "pinned_prayers_delete_own" ON public.pinned_prayers FOR DELETE TO authenticated
  USING (public.is_6bro_member() AND auth.uid() = user_id);

CREATE POLICY "pinned_prayer_reactions_select_member" ON public.pinned_prayer_reactions FOR SELECT TO authenticated
  USING (public.is_6bro_member());
CREATE POLICY "pinned_prayer_reactions_insert_own" ON public.pinned_prayer_reactions FOR INSERT TO authenticated
  WITH CHECK (public.is_6bro_member() AND auth.uid() = user_id);
CREATE POLICY "pinned_prayer_reactions_delete_own" ON public.pinned_prayer_reactions FOR DELETE TO authenticated
  USING (public.is_6bro_member() AND auth.uid() = user_id);
