package vn.tanlua.d3d;

import android.content.ContentProvider;
import android.content.ContentValues;
import android.content.res.AssetFileDescriptor;
import android.database.Cursor;
import android.database.MatrixCursor;
import android.net.Uri;
import android.os.ParcelFileDescriptor;
import android.provider.OpenableColumns;

import java.io.File;
import java.io.FileNotFoundException;

/**
 * Chỉ để mở ĐÚNG MỘT file: bản APK vừa tải về trong bộ nhớ riêng của app (Updater.apkFile()), qua content://
 * thay vì file:// (Android 7+ cấm file:// giữa các app, ném FileUriExposedException). Không có Gradle/AndroidX
 * trong dự án nên tự viết bản rút gọn này thay vì androidx.core.content.FileProvider.
 */
public class ApkFileProvider extends ContentProvider {
    @Override
    public boolean onCreate() { return true; }

    private File file() { return Updater.apkFile(getContext()); }

    @Override
    public Cursor query(Uri uri, String[] proj, String sel, String[] selArgs, String sort) {
        File f = file();
        MatrixCursor c = new MatrixCursor(new String[] { OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE });
        c.addRow(new Object[] { f.getName(), f.length() });
        return c;
    }

    @Override
    public String getType(Uri uri) { return "application/vnd.android.package-archive"; }

    @Override
    public ParcelFileDescriptor openFile(Uri uri, String mode) throws FileNotFoundException {
        return ParcelFileDescriptor.open(file(), ParcelFileDescriptor.MODE_READ_ONLY);
    }

    @Override
    public AssetFileDescriptor openAssetFile(Uri uri, String mode) throws FileNotFoundException {
        return new AssetFileDescriptor(openFile(uri, mode), 0, AssetFileDescriptor.UNKNOWN_LENGTH);
    }

    @Override
    public Uri insert(Uri uri, ContentValues v) { throw new UnsupportedOperationException(); }

    @Override
    public int update(Uri uri, ContentValues v, String sel, String[] selArgs) { throw new UnsupportedOperationException(); }

    @Override
    public int delete(Uri uri, String sel, String[] selArgs) { throw new UnsupportedOperationException(); }
}
